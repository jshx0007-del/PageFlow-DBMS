const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { query, withTransaction } = require('../db');
const { staffOrLibrarian } = require('../middleware/auth');
const { HttpError } = require('../utils/http');
const { parseMember, toId, likeTerm, paging, qs, checkPassword, MEMBERSHIP_TYPES } = require('../utils/validate');
const { LOAN_POLICY } = require('../utils/policy');

const SELECT_MEMBER = `
  SELECT m.member_id, m.full_name, m.email, m.phone, m.registration_date, m.membership_type,
         (SELECT COUNT(*) FROM borrow_records r WHERE r.member_id = m.member_id AND r.status = 'ISSUED') AS active_loans,
         (SELECT COUNT(*) FROM borrow_records r WHERE r.member_id = m.member_id AND r.status = 'ISSUED' AND r.due_date < CURRENT_DATE) AS overdue_loans,
         (SELECT COUNT(*) FROM borrow_records r WHERE r.member_id = m.member_id) AS total_loans,
         EXISTS (SELECT 1 FROM users u WHERE u.member_id = m.member_id) AS has_login
    FROM members m`;

const HISTORY = `
  SELECT r.borrow_id, r.book_id, b.title, b.isbn, r.issue_date, r.due_date, r.return_date,
         CASE WHEN r.status = 'ISSUED' AND r.due_date < CURRENT_DATE THEN 'OVERDUE' ELSE r.status END AS display_status,
         GREATEST(DATEDIFF(COALESCE(r.return_date, CURRENT_DATE), r.due_date), 0) AS days_late
    FROM borrow_records r JOIN books b ON b.book_id = r.book_id
   WHERE r.member_id = ?
   ORDER BY (r.status = 'ISSUED') DESC, r.issue_date DESC, r.borrow_id DESC`;

async function memberDetail(id) {
  const [member] = await query(`${SELECT_MEMBER} WHERE m.member_id = ?`, [id]);
  if (!member) throw new HttpError(404, 'Member not found.');
  return { ...member, policy: LOAN_POLICY[member.membership_type], history: await query(HISTORY, [id]) };
}

// A student may view only their own record. Declared before the staff/librarian guard.
router.get('/me', async (req, res) => {
  if (!req.user.member_id) throw new HttpError(404, 'This account is not linked to a member.');
  res.json(await memberDetail(req.user.member_id));
});

router.use(staffOrLibrarian);

router.get('/', async (req, res) => {
  const where = [];
  const params = [];
  const q = qs(req.query.q);
  if (q) {
    const idMatch = /^\d{1,9}$/.test(q) ? Number(q) : 0;
    where.push('(m.full_name LIKE ? OR m.email LIKE ? OR m.phone LIKE ? OR m.member_id = ?)');
    params.push(likeTerm(q), likeTerm(q), likeTerm(q), idMatch);
  }
  if (MEMBERSHIP_TYPES.includes(req.query.type)) { where.push('m.membership_type = ?'); params.push(req.query.type); }
  const clause = where.length ? ` WHERE ${where.join(' AND ')}` : '';
  const { page, pageSize, limitParams } = paging(req.query);
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM members m${clause}`, params);
  const rows = await query(`${SELECT_MEMBER}${clause} ORDER BY m.full_name, m.member_id LIMIT ? OFFSET ?`, [...params, ...limitParams]);
  res.json({ rows, total, page, pageSize });
});

router.get('/:id', async (req, res) => res.json(await memberDetail(toId(req.params.id, 'member ID'))));

async function checkRegistrationDate(conn, date) {
  if (!date) return;
  const [{ future }] = await query('SELECT ? > CURRENT_DATE AS future', [date], conn);
  if (future) throw new HttpError(400, 'Please correct the highlighted fields.', { registration_date: 'Cannot be in the future.' });
}

async function saveLogin(conn, memberId, email, password) {
  const hash = await bcrypt.hash(password, 12);
  const [existing] = await query('SELECT user_id FROM users WHERE member_id = ?', [memberId], conn);
  if (existing) await conn.execute('UPDATE users SET password_hash = ? WHERE user_id = ?', [hash, existing.user_id]);
  else await conn.execute("INSERT INTO users (username, password_hash, role, member_id) VALUES (?, ?, 'STUDENT', ?)", [email, hash, memberId]);
}

router.post('/', async (req, res) => {
  const m = parseMember(req.body);
  if (m.password && m.membership_type !== 'STUDENT') throw new HttpError(400, 'Only student members can have a student login.', { password: 'Students only.' });
  const id = await withTransaction(async (conn) => {
    await checkRegistrationDate(conn, m.registration_date);
    const [result] = await conn.execute(
      'INSERT INTO members (full_name, email, phone, registration_date, membership_type) VALUES (?, ?, ?, COALESCE(?, CURRENT_DATE), ?)',
      [m.full_name, m.email, m.phone, m.registration_date, m.membership_type]
    );
    if (m.password) await saveLogin(conn, result.insertId, m.email, m.password);
    return result.insertId;
  });
  res.status(201).json(await memberDetail(id));
});

router.put('/:id', async (req, res) => {
  const id = toId(req.params.id, 'member ID');
  const m = parseMember({ ...req.body, password: null });
  await withTransaction(async (conn) => {
    const [current] = await query('SELECT registration_date FROM members WHERE member_id = ? FOR UPDATE', [id], conn);
    if (!current) throw new HttpError(404, 'Member not found.');
    const regDate = m.registration_date || current.registration_date;
    await checkRegistrationDate(conn, regDate);
    const [{ first }] = await query('SELECT MIN(issue_date) AS first FROM borrow_records WHERE member_id = ?', [id], conn);
    if (first && regDate > first) {
      throw new HttpError(409, 'Registration date cannot be after the first loan.', { registration_date: `Must be on or before ${first}.` });
    }
    await conn.execute(
      'UPDATE members SET full_name = ?, email = ?, phone = ?, registration_date = ?, membership_type = ? WHERE member_id = ?',
      [m.full_name, m.email, m.phone, regDate, m.membership_type, id]
    );
    // The student's username is their email; a member who stops being a student loses the student login.
    if (m.membership_type === 'STUDENT') await conn.execute('UPDATE users SET username = ? WHERE member_id = ?', [m.email, id]);
    else await conn.execute('DELETE FROM users WHERE member_id = ?', [id]);
  });
  res.json(await memberDetail(id));
});

router.put('/:id/login', async (req, res) => {
  const id = toId(req.params.id, 'member ID');
  const problem = checkPassword(req.body?.password);
  if (problem) throw new HttpError(400, problem, { password: problem });
  await withTransaction(async (conn) => {
    const [member] = await query('SELECT email, membership_type FROM members WHERE member_id = ? FOR UPDATE', [id], conn);
    if (!member) throw new HttpError(404, 'Member not found.');
    if (member.membership_type !== 'STUDENT') throw new HttpError(409, 'Only student members can have a student login.');
    await saveLogin(conn, id, member.email, req.body.password);
  });
  res.json({ message: 'Student login saved.' });
});

router.delete('/:id', async (req, res) => {
  const id = toId(req.params.id, 'member ID');
  await withTransaction(async (conn) => {
    const [member] = await query('SELECT member_id FROM members WHERE member_id = ? FOR UPDATE', [id], conn);
    if (!member) throw new HttpError(404, 'Member not found.');
    const [{ total }] = await query('SELECT COUNT(*) AS total FROM borrow_records WHERE member_id = ?', [id], conn);
    if (total > 0) throw new HttpError(409, 'This member has borrowing history, which must be kept, so the record cannot be deleted.');
    await conn.execute('DELETE FROM members WHERE member_id = ?', [id]); // login row cascades
  });
  res.status(204).end();
});

module.exports = router;
