const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { query } = require('../db');
const { librarianOnly } = require('../middleware/auth');
const { HttpError } = require('../utils/http');
const { parseStaff, toId, likeTerm, qs } = require('../utils/validate');

router.use(librarianOnly);

const SELECT_STAFF = "SELECT user_id, username, role, created_at FROM users WHERE role = 'STAFF'";

router.get('/', async (req, res) => {
  const q = qs(req.query.q);
  const rows = q
    ? await query(`${SELECT_STAFF} AND username LIKE ? ORDER BY username, user_id`, [likeTerm(q)])
    : await query(`${SELECT_STAFF} ORDER BY username, user_id`);
  res.json({ rows });
});

router.post('/', async (req, res) => {
  const { username, password } = parseStaff(req.body, { requirePassword: true });
  const hash = await bcrypt.hash(password, 12);
  let insert;
  try {
    insert = await query(
      "INSERT INTO users (username, password_hash, role) VALUES (?, ?, 'STAFF')",
      [username, hash]
    );
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      throw new HttpError(409, 'This username is already in use.', { username: 'Already in use.' });
    }
    throw err;
  }
  const [created] = await query(`${SELECT_STAFF} AND user_id = ?`, [insert.insertId]);
  res.status(201).json(created);
});

router.put('/:id', async (req, res) => {
  const id = toId(req.params.id, 'staff ID');
  const { username, password } = parseStaff(req.body, { requirePassword: false });
  const [existing] = await query(`${SELECT_STAFF} AND user_id = ?`, [id]);
  if (!existing) throw new HttpError(404, 'Staff account not found.');

  try {
    if (password) {
      const hash = await bcrypt.hash(password, 12);
      await query(
        "UPDATE users SET username = ?, password_hash = ? WHERE user_id = ? AND role = 'STAFF'",
        [username, hash, id]
      );
    } else {
      await query(
        "UPDATE users SET username = ? WHERE user_id = ? AND role = 'STAFF'",
        [username, id]
      );
    }
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      throw new HttpError(409, 'This username is already in use.', { username: 'Already in use.' });
    }
    throw err;
  }
  const [updated] = await query(`${SELECT_STAFF} AND user_id = ?`, [id]);
  res.json(updated);
});

router.delete('/:id', async (req, res) => {
  const id = toId(req.params.id, 'staff ID');
  const result = await query("DELETE FROM users WHERE user_id = ? AND role = 'STAFF'", [id]);
  if (result.affectedRows !== 1) throw new HttpError(404, 'Staff account not found.');
  res.status(204).end();
});

module.exports = router;
