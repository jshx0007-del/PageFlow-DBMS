const router = require('express').Router();
const { query, withTransaction } = require('../db');
const { staffOrLibrarian } = require('../middleware/auth');
const { HttpError } = require('../utils/http');
const { toId, isDate, likeTerm, paging, qs } = require('../utils/validate');
const { LOAN_POLICY, MAX_LOAN_DAYS, MAX_ACTIVE_VIOLATIONS } = require('../utils/policy');

router.use(staffOrLibrarian);

const FROM = `
    FROM borrow_records r
    JOIN books b   ON b.book_id = r.book_id
    JOIN members m ON m.member_id = r.member_id`;
const SELECT_LOAN = `
  SELECT r.borrow_id, r.book_id, b.title, b.isbn, r.member_id, m.full_name, r.issue_date, r.due_date, r.return_date, r.status,
         CASE WHEN r.status = 'ISSUED' AND r.due_date < CURRENT_DATE THEN 'OVERDUE' ELSE r.status END AS display_status,
         GREATEST(DATEDIFF(COALESCE(r.return_date, CURRENT_DATE), r.due_date), 0) AS days_late,
         COALESCE(si.full_name, ui.username) AS issued_by_name,
         COALESCE(sr.full_name, ur.username) AS returned_by_name ${FROM}
    LEFT JOIN users ui ON ui.user_id = r.issued_by
    LEFT JOIN staff si ON si.staff_id = ui.staff_id
    LEFT JOIN users ur ON ur.user_id = r.returned_by
    LEFT JOIN staff sr ON sr.staff_id = ur.staff_id`;

const STATUS_FILTERS = {
  active: "r.status = 'ISSUED'",
  overdue: "r.status = 'ISSUED' AND r.due_date < CURRENT_DATE",
  returned: "r.status = 'RETURNED'",
};

router.get('/', async (req, res) => {
  const where = [];
  const params = [];
  if (Object.hasOwn(STATUS_FILTERS, req.query.status)) where.push(STATUS_FILTERS[req.query.status]);
  const q = qs(req.query.q);
  if (q) {
    where.push('(b.title LIKE ? OR b.isbn LIKE ? OR m.full_name LIKE ?)');
    params.push(likeTerm(q), likeTerm(q), likeTerm(q));
  }
  const clause = where.length ? ` WHERE ${where.join(' AND ')}` : '';
  const order = req.query.status === 'overdue' || req.query.status === 'active'
    ? 'r.due_date ASC, r.borrow_id' : 'r.issue_date DESC, r.borrow_id DESC';
  const { page, pageSize, limitParams } = paging(req.query);
  const [{ total }] = await query(`SELECT COUNT(*) AS total ${FROM}${clause}`, params);
  const rows = await query(`${SELECT_LOAN}${clause} ORDER BY ${order} LIMIT ? OFFSET ?`, [...params, ...limitParams]);
  res.json({ rows, total, page, pageSize });
});

// Data for the issue form. "today" comes from MySQL so the UI and database agree on dates.
router.get('/options', async (req, res) => {
  const [{ today }] = await query('SELECT CURRENT_DATE AS today');
  const members = await query(
    `SELECT m.member_id, m.full_name, m.email, m.membership_type,
            COUNT(r.borrow_id) AS active_loans,
            COALESCE(SUM(r.due_date < CURRENT_DATE), 0) AS overdue_loans,
            (SELECT COUNT(*) FROM violations v WHERE v.member_id = m.member_id AND v.cleared_at IS NULL) AS active_violations
       FROM members m
       LEFT JOIN borrow_records r ON r.member_id = m.member_id AND r.status = 'ISSUED'
      GROUP BY m.member_id ORDER BY m.full_name`
  );
  const books = await query(
    `SELECT b.book_id, b.title, b.isbn, a.author_name, b.available_copies, b.total_copies
       FROM books b JOIN authors a ON a.author_id = b.author_id ORDER BY b.title`
  );
  res.json({ today, members, books, policy: LOAN_POLICY, maxLoanDays: MAX_LOAN_DAYS, maxViolations: MAX_ACTIVE_VIOLATIONS });
});

/*
 * ISSUE — one atomic transaction. Row locks (SELECT ... FOR UPDATE) serialize concurrent
 * requests for the same member or book, so the last copy can never be lent twice.
 */
router.post('/issue', async (req, res) => {
  const bookId = toId(req.body?.book_id, 'book');
  const memberId = toId(req.body?.member_id, 'member');
  const dueDate = req.body?.due_date || null;
  if (dueDate && !isDate(dueDate)) throw new HttpError(400, 'Enter a valid due date.', { due_date: 'Invalid date.' });

  const loan = await withTransaction(async (conn) => {
    const [member] = await query('SELECT full_name, membership_type FROM members WHERE member_id = ? FOR UPDATE', [memberId], conn);
    if (!member) throw new HttpError(404, 'Member not found.');
    const [book] = await query('SELECT title, available_copies FROM books WHERE book_id = ? FOR UPDATE', [bookId], conn);
    if (!book) throw new HttpError(404, 'Book not found.');
    if (book.available_copies < 1) throw new HttpError(409, `No copies of "${book.title}" are available.`);

    const [{ strikes }] = await query('SELECT COUNT(*) AS strikes FROM violations WHERE member_id = ? AND cleared_at IS NULL', [memberId], conn);
    if (strikes >= MAX_ACTIVE_VIOLATIONS) {
      throw new HttpError(409, `${member.full_name} has ${strikes} active violations and cannot borrow until the librarian clears one.`);
    }

    const policy = LOAN_POLICY[member.membership_type];
    const [mine] = await query(
      `SELECT COUNT(*) AS active,
              COALESCE(SUM(due_date < CURRENT_DATE), 0) AS overdue,
              COALESCE(SUM(book_id = ?), 0) AS same_book
         FROM borrow_records WHERE member_id = ? AND status = 'ISSUED'`,
      [bookId, memberId], conn
    );
    if (mine.same_book > 0) throw new HttpError(409, `${member.full_name} already has a copy of this book.`);
    if (mine.overdue > 0) throw new HttpError(409, `${member.full_name} has overdue books. They must be returned before borrowing again.`);
    if (mine.active >= policy.maxLoans) throw new HttpError(409, `${member.full_name} has reached the limit of ${policy.maxLoans} loans for ${member.membership_type.toLowerCase()} members.`);

    const [dates] = await query(
      `SELECT COALESCE(?, DATE_ADD(CURRENT_DATE, INTERVAL ? DAY)) AS due,
              DATEDIFF(COALESCE(?, DATE_ADD(CURRENT_DATE, INTERVAL ? DAY)), CURRENT_DATE) AS days`,
      [dueDate, String(policy.loanDays), dueDate, String(policy.loanDays)], conn
    );
    if (dates.days < 1 || dates.days > MAX_LOAN_DAYS) {
      throw new HttpError(400, `Due date must be 1 to ${MAX_LOAN_DAYS} days from today.`, { due_date: 'Out of range.' });
    }

    const [update] = await conn.execute('UPDATE books SET available_copies = available_copies - 1 WHERE book_id = ? AND available_copies > 0', [bookId]);
    if (update.affectedRows !== 1) throw new HttpError(409, 'No copies are available.');
    const [insert] = await conn.execute(
      "INSERT INTO borrow_records (book_id, member_id, issue_date, due_date, status, issued_by) VALUES (?, ?, CURRENT_DATE, ?, 'ISSUED', ?)",
      [bookId, memberId, String(dates.due).slice(0, 10), req.user.user_id]
    );
    const [row] = await query(`${SELECT_LOAN} WHERE r.borrow_id = ?`, [insert.insertId], conn);
    return row;
  });
  res.status(201).json(loan);
});

/* RETURN — closes the loan and restores inventory atomically. A loan can only be returned once. */
router.post('/:id/return', async (req, res) => {
  const borrowId = toId(req.params.id, 'loan ID');
  const loan = await withTransaction(async (conn) => {
    const [record] = await query('SELECT book_id, status FROM borrow_records WHERE borrow_id = ? FOR UPDATE', [borrowId], conn);
    if (!record) throw new HttpError(404, 'Loan not found.');
    if (record.status === 'RETURNED') throw new HttpError(409, 'This loan has already been returned.');
    await conn.execute(
      "UPDATE borrow_records SET status = 'RETURNED', return_date = CURRENT_DATE, returned_by = ? WHERE borrow_id = ?",
      [req.user.user_id, borrowId]
    );
    const [update] = await conn.execute(
      'UPDATE books SET available_copies = available_copies + 1 WHERE book_id = ? AND available_copies < total_copies',
      [record.book_id]
    );
    // If inventory is inconsistent, abort: the loan update above is rolled back too.
    if (update.affectedRows !== 1) throw new HttpError(409, 'Inventory is inconsistent for this book; the return was not recorded.');
    const [row] = await query(`${SELECT_LOAN} WHERE r.borrow_id = ?`, [borrowId], conn);
    return row;
  });
  res.json(loan);
});

module.exports = router;
