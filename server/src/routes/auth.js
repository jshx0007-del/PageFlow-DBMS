const router = require('express').Router();
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { query } = require('../db');
const { sign, authenticate } = require('../middleware/auth');
const { HttpError } = require('../utils/http');

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 20, skipSuccessfulRequests: true,
  standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Too many failed sign-in attempts. Try again in a few minutes.' },
});
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

router.post('/login', loginLimiter, async (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!username || !password) throw new HttpError(400, 'Enter your username and password.');
  const [user] = await query(
    `SELECT u.user_id, u.username, u.password_hash, u.role, u.member_id, u.staff_id,
            COALESCE(m.full_name, s.full_name) AS full_name, s.is_active
       FROM users u
       LEFT JOIN members m ON m.member_id = u.member_id
       LEFT JOIN staff s ON s.staff_id = u.staff_id
      WHERE u.username = ?`,
    [username]
  );
  // Always compare, so response time does not reveal whether the username exists.
  const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
  // Deactivated staff get the same reply as a wrong password.
  if (!user || !ok || (user.role === 'STAFF' && !user.is_active)) throw new HttpError(401, 'Incorrect username or password.');
  const { password_hash, is_active, ...safe } = user;
  res.json({ token: sign(user), user: safe });
});

router.get('/me', authenticate, (req, res) => res.json({ user: req.user }));

module.exports = router;
