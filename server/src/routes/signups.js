// Student self-registration with librarian approval.
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { query, withTransaction } = require('../db');
const { authenticate, librarianOnly } = require('../middleware/auth');
const { HttpError } = require('../utils/http');
const { parseMember, toId, checkPassword } = require('../utils/validate');

const MAX_PENDING = 200;
// The same reply whether or not the email is already known, so the public form
// cannot be used to find out who is a library member.
const RECEIVED = 'Request received. If this email can be registered, a librarian will review it. You can sign in after it is approved.';

const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Too many sign-up attempts. Please try again later.' },
});

/* PUBLIC: submit a request. It creates no member and no login. */
router.post('/', signupLimiter, async (req, res) => {
  const body = req.body || {};
  // Only these fields are read. The role and membership type can never be chosen by the visitor.
  const data = parseMember({
    full_name: body.full_name, email: body.email, phone: body.phone,
    password: body.password, membership_type: 'STUDENT',
  });
  const problem = checkPassword(body.password);
  if (problem) throw new HttpError(400, 'Please correct the highlighted fields.', { password: problem });

  const [{ pending }] = await query('SELECT COUNT(*) AS pending FROM signup_requests');
  if (pending >= MAX_PENDING) throw new HttpError(429, 'Sign-ups are paused. Please ask at the library desk.');

  const hash = await bcrypt.hash(body.password, 12); // hashed first so timing stays similar
  const [{ taken }] = await query(
    `SELECT EXISTS (SELECT 1 FROM members WHERE email = ?)
         OR EXISTS (SELECT 1 FROM users WHERE username = ?) AS taken`,
    [data.email, data.email]
  );
  if (!taken) {
    try {
      await query(
        'INSERT INTO signup_requests (full_name, email, phone, password_hash) VALUES (?, ?, ?, ?)',
        [data.full_name, data.email, data.phone, hash]
      );
    } catch (err) {
      // A request is already pending: keep the first one, never overwrite its password.
      if (err.code !== 'ER_DUP_ENTRY') throw err;
    }
  }
  res.status(202).json({ message: RECEIVED });
});

/* Everything below is for signed-in librarians. */
router.use(authenticate, librarianOnly);

router.get('/', async (req, res) => {
  const rows = await query(
    `SELECT request_id, full_name, email, phone, requested_at
       FROM signup_requests ORDER BY requested_at, request_id`
  );
  res.json({ rows });
});

/* APPROVE: create the member and login, and remove the request, all or nothing. */
router.post('/:id/approve', async (req, res) => {
  const id = toId(req.params.id, 'request ID');
  const member = await withTransaction(async (conn) => {
    const [request] = await query('SELECT * FROM signup_requests WHERE request_id = ? FOR UPDATE', [id], conn);
    if (!request) throw new HttpError(404, 'This request has already been handled.');
    const [existing] = await query('SELECT member_id FROM members WHERE email = ?', [request.email], conn);
    if (existing) {
      throw new HttpError(409, 'A member with this email now exists. Reject this request, then create the login from the member\'s page.');
    }
    const [insert] = await conn.execute(
      "INSERT INTO members (full_name, email, phone, membership_type) VALUES (?, ?, ?, 'STUDENT')",
      [request.full_name, request.email, request.phone]
    );
    await conn.execute(
      "INSERT INTO users (username, password_hash, role, member_id) VALUES (?, ?, 'STUDENT', ?)",
      [request.email, request.password_hash, insert.insertId]
    );
    await conn.execute('DELETE FROM signup_requests WHERE request_id = ?', [id]);
    return { member_id: insert.insertId, full_name: request.full_name };
  });
  res.status(201).json(member);
});

router.delete('/:id', async (req, res) => {
  const result = await query('DELETE FROM signup_requests WHERE request_id = ?', [toId(req.params.id, 'request ID')]);
  if (result.affectedRows !== 1) throw new HttpError(404, 'This request has already been handled.');
  res.status(204).end();
});

module.exports = router;
