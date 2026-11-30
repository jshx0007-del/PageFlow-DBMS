// Staff accounts. Only the librarian can manage them; there is no staff self-registration.
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { query, withTransaction } = require('../db');
const { librarianOnly } = require('../middleware/auth');
const { HttpError } = require('../utils/http');
const { parseMember, toId, checkPassword } = require('../utils/validate');

router.use(librarianOnly);

const SELECT_STAFF = `
  SELECT s.staff_id, s.full_name, s.email, s.phone, s.joined_date, s.is_active,
         (SELECT COUNT(*) FROM borrow_records r WHERE r.issued_by = u.user_id)   AS books_issued,
         (SELECT COUNT(*) FROM borrow_records r WHERE r.returned_by = u.user_id) AS returns_processed,
         (SELECT COUNT(*) FROM violations v WHERE v.recorded_by = u.user_id)     AS violations_recorded
    FROM staff s JOIN users u ON u.staff_id = s.staff_id`;

/** Same name, email and phone rules as for members. */
function parseStaff(body = {}) {
  const { full_name, email, phone } = parseMember({
    full_name: body.full_name, email: body.email, phone: body.phone, membership_type: 'STUDENT',
  });
  return { full_name, email, phone };
}

function requirePassword(password) {
  const problem = checkPassword(password);
  if (problem) throw new HttpError(400, problem, { password: problem });
}

const findStaff = async (id) => (await query(`${SELECT_STAFF} WHERE s.staff_id = ?`, [id]))[0];

async function lockStaff(conn, id) {
  const [row] = await query('SELECT staff_id FROM staff WHERE staff_id = ? FOR UPDATE', [id], conn);
  if (!row) throw new HttpError(404, 'Staff member not found.');
}

router.get('/', async (req, res) => {
  res.json({ rows: await query(`${SELECT_STAFF} ORDER BY s.is_active DESC, s.full_name, s.staff_id`) });
});

router.post('/', async (req, res) => {
  const data = parseStaff(req.body);
  requirePassword(req.body?.password);
  const hash = await bcrypt.hash(req.body.password, 12);
  const id = await withTransaction(async (conn) => {
    const [insert] = await conn.execute(
      'INSERT INTO staff (full_name, email, phone) VALUES (?, ?, ?)', [data.full_name, data.email, data.phone]
    );
    await conn.execute(
      "INSERT INTO users (username, password_hash, role, staff_id) VALUES (?, ?, 'STAFF', ?)",
      [data.email, hash, insert.insertId]
    );
    return insert.insertId;
  });
  res.status(201).json(await findStaff(id));
});

router.put('/:id', async (req, res) => {
  const id = toId(req.params.id, 'staff ID');
  const data = parseStaff(req.body);
  await withTransaction(async (conn) => {
    await lockStaff(conn, id);
    await conn.execute('UPDATE staff SET full_name = ?, email = ?, phone = ? WHERE staff_id = ?', [data.full_name, data.email, data.phone, id]);
    await conn.execute('UPDATE users SET username = ? WHERE staff_id = ?', [data.email, id]);
  });
  res.json(await findStaff(id));
});

router.put('/:id/password', async (req, res) => {
  const id = toId(req.params.id, 'staff ID');
  requirePassword(req.body?.password);
  const result = await query('UPDATE users SET password_hash = ? WHERE staff_id = ?', [await bcrypt.hash(req.body.password, 12), id]);
  if (result.affectedRows !== 1) throw new HttpError(404, 'Staff member not found.');
  res.json({ message: 'Password reset.' });
});

// Deactivate or reactivate. Records are kept so past activity stays attributed.
router.put('/:id/status', async (req, res) => {
  const id = toId(req.params.id, 'staff ID');
  if (typeof req.body?.active !== 'boolean') throw new HttpError(400, 'State whether the account should be active.');
  await withTransaction(async (conn) => {
    await lockStaff(conn, id);
    await conn.execute('UPDATE staff SET is_active = ? WHERE staff_id = ?', [req.body.active ? 1 : 0, id]);
  });
  res.json(await findStaff(id));
});

module.exports = router;
