// Self-registration (student or staff) with librarian/staff approval.
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { query, withTransaction } = require('../db');
const { authenticate, staffOrLibrarian } = require('../middleware/auth');
const { HttpError } = require('../utils/http');
const { parseMember, parseStaff, toId, checkPassword } = require('../utils/validate');

const MAX_PENDING = 200;
const VALID_REQUEST_ROLES = ['STUDENT', 'STAFF'];
// The same reply whether or not the email/username is already known, so the public form
// cannot be used to find out who is a library member or staff.
const RECEIVED_STUDENT = 'Request received. If this email can be registered, a librarian will review it. You can sign in after it is approved.';
const RECEIVED_STAFF = 'Request received. A librarian will review your staff application. You can sign in after it is approved.';

const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Too many sign-up attempts. Please try again later.' },
});

/* PUBLIC: submit a request. It creates no member and no login. */
router.post('/', signupLimiter, async (req, res) => {
  const body = req.body || {};
  const requestedRole = typeof body.requested_role === 'string' ? body.requested_role.toUpperCase() : 'STUDENT';
  if (!VALID_REQUEST_ROLES.includes(requestedRole)) {
    throw new HttpError(400, 'Invalid role.', { requested_role: 'Choose Student or Staff.' });
  }

  let username;
  if (requestedRole === 'STAFF') {
    // Staff signup: validate username + password only (no member fields)
    const staffData = parseStaff({ username: body.username, password: body.password }, { requirePassword: true });
    username = staffData.username;
    // For staff, we store the username in full_name, email, and phone as placeholders
    // since the signup_requests table requires them. We'll use username for the login.
    const problem = checkPassword(body.password);
    if (problem) throw new HttpError(400, 'Please correct the highlighted fields.', { password: problem });
  } else {
    // Student signup: validate member fields
    const data = parseMember({
      full_name: body.full_name, email: body.email, phone: body.phone,
      password: body.password, membership_type: 'STUDENT',
    });
    username = data.email;
    const problem = checkPassword(body.password);
    if (problem) throw new HttpError(400, 'Please correct the highlighted fields.', { password: problem });
  }

  const [{ pending }] = await query('SELECT COUNT(*) AS pending FROM signup_requests');
  if (pending >= MAX_PENDING) throw new HttpError(429, 'Sign-ups are paused. Please ask at the library desk.');

  const hash = await bcrypt.hash(body.password, 12);

  if (requestedRole === 'STAFF') {
    const [{ taken }] = await query(
      'SELECT EXISTS (SELECT 1 FROM users WHERE username = ?) AS taken',
      [username]
    );
    if (!taken) {
      try {
        await query(
          'INSERT INTO signup_requests (full_name, email, phone, password_hash, requested_role) VALUES (?, ?, ?, ?, ?)',
          [body.full_name?.trim() || username, username, body.phone?.trim() || '-', hash, 'STAFF']
        );
      } catch (err) {
        if (err.code !== 'ER_DUP_ENTRY') throw err;
      }
    }
    res.status(202).json({ message: RECEIVED_STAFF });
  } else {
    const email = username;
    const [{ taken }] = await query(
      `SELECT EXISTS (SELECT 1 FROM members WHERE email = ?)
           OR EXISTS (SELECT 1 FROM users WHERE username = ?) AS taken`,
      [email, email]
    );
    if (!taken) {
      try {
        await query(
          'INSERT INTO signup_requests (full_name, email, phone, password_hash, requested_role) VALUES (?, ?, ?, ?, ?)',
          [body.full_name.trim(), email, body.phone.trim(), hash, 'STUDENT']
        );
      } catch (err) {
        if (err.code !== 'ER_DUP_ENTRY') throw err;
      }
    }
    res.status(202).json({ message: RECEIVED_STUDENT });
  }
});

/* Everything below is for signed-in staff and librarians. */
router.use(authenticate, staffOrLibrarian);

router.get('/', async (req, res) => {
  const rows = await query(
    `SELECT request_id, full_name, email, phone, requested_role, requested_at
       FROM signup_requests ORDER BY requested_at, request_id`
  );
  res.json({ rows });
});

/* APPROVE: create the member/login and remove the request, all or nothing. */
router.post('/:id/approve', async (req, res) => {
  const id = toId(req.params.id, 'request ID');
  const result = await withTransaction(async (conn) => {
    const [request] = await query('SELECT * FROM signup_requests WHERE request_id = ? FOR UPDATE', [id], conn);
    if (!request) throw new HttpError(404, 'This request has already been handled.');

    if (request.requested_role === 'STAFF') {
      // Staff approval: create a user login only (no member record needed)
      const [existingUser] = await query('SELECT user_id FROM users WHERE username = ?', [request.email], conn);
      if (existingUser) {
        throw new HttpError(409, 'A user with this username already exists. Reject this request.');
      }
      await conn.execute(
        "INSERT INTO users (username, password_hash, role) VALUES (?, ?, 'STAFF')",
        [request.email, request.password_hash]
      );
      await conn.execute('DELETE FROM signup_requests WHERE request_id = ?', [id]);
      return { username: request.email, full_name: request.full_name, role: 'STAFF' };
    } else {
      // Student approval: create member + student login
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
      return { member_id: insert.insertId, full_name: request.full_name, role: 'STUDENT' };
    }
  });
  res.status(201).json(result);
});

router.delete('/:id', async (req, res) => {
  const result = await query('DELETE FROM signup_requests WHERE request_id = ?', [toId(req.params.id, 'request ID')]);
  if (result.affectedRows !== 1) throw new HttpError(404, 'This request has already been handled.');
  res.status(204).end();
});

module.exports = router;
