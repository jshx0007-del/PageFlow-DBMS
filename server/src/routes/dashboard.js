const router = require('express').Router();
const { pool, query } = require('../db');

router.get('/', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    // All figures come from one consistent snapshot, so they always agree with each other.
    await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await conn.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');

    const [stats] = await query(
      `SELECT
         (SELECT COUNT(*) FROM books)                                   AS total_titles,
         (SELECT COALESCE(SUM(total_copies), 0) FROM books)             AS total_books,
         (SELECT COALESCE(SUM(available_copies), 0) FROM books)         AS available_books,
         (SELECT COUNT(*) FROM borrow_records WHERE status = 'ISSUED')  AS borrowed_books,
         (SELECT COUNT(*) FROM members)                                 AS total_members,
         (SELECT COUNT(*) FROM borrow_records WHERE status = 'ISSUED' AND due_date < CURRENT_DATE) AS overdue_books`,
      [], conn
    );

    // Recursive CTE produces all 12 months, including months with no activity.
    const trends = await query(
      `WITH RECURSIVE months (month_start, n) AS (
         SELECT CAST(DATE_FORMAT(CURRENT_DATE, '%Y-%m-01') AS DATE), 1
         UNION ALL
         SELECT DATE_SUB(month_start, INTERVAL 1 MONTH), n + 1 FROM months WHERE n < 12
       )
       SELECT DATE_FORMAT(month_start, '%Y-%m') AS month,
              (SELECT COUNT(*) FROM borrow_records r WHERE r.issue_date >= month_start AND r.issue_date < month_start + INTERVAL 1 MONTH) AS issued,
              (SELECT COUNT(*) FROM borrow_records r WHERE r.return_date >= month_start AND r.return_date < month_start + INTERVAL 1 MONTH) AS returned
         FROM months ORDER BY month_start`,
      [], conn
    );

    const popular = await query(
      `SELECT b.book_id, b.title, a.author_name, COUNT(r.borrow_id) AS borrow_count
         FROM borrow_records r
         JOIN books b ON b.book_id = r.book_id
         JOIN authors a ON a.author_id = b.author_id
        GROUP BY b.book_id, b.title, a.author_name
        ORDER BY borrow_count DESC, b.title LIMIT 6`,
      [], conn
    );

    const categories = await query(
      `SELECT c.category_name, COALESCE(SUM(b.available_copies), 0) AS available,
              COALESCE(SUM(b.total_copies - b.available_copies), 0) AS borrowed
         FROM categories c JOIN books b ON b.category_id = c.category_id
        GROUP BY c.category_id, c.category_name ORDER BY SUM(b.total_copies) DESC, c.category_name`,
      [], conn
    );

    // Students see only their own transactions.
    const own = req.user.role === 'STUDENT';
    const filter = own ? 'AND r.member_id = ?' : '';
    const params = own ? [req.user.member_id, req.user.member_id] : [];
    const recent = await query(
      `SELECT t.borrow_id, t.type, t.event_date, b.title, m.full_name
         FROM (
           SELECT r.borrow_id, r.book_id, r.member_id, 'ISSUE' AS type, r.issue_date AS event_date FROM borrow_records r WHERE 1 = 1 ${filter}
           UNION ALL
           SELECT r.borrow_id, r.book_id, r.member_id, 'RETURN', r.return_date FROM borrow_records r WHERE r.return_date IS NOT NULL ${filter}
         ) t
         JOIN books b ON b.book_id = t.book_id
         JOIN members m ON m.member_id = t.member_id
        ORDER BY t.event_date DESC, t.borrow_id DESC LIMIT 8`,
      params, conn
    );

    const [{ now }] = await query('SELECT NOW() AS now', [], conn);
    await conn.commit();
    res.json({ stats, trends, popular, categories, recent, generated_at: now });
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
});

module.exports = router;
