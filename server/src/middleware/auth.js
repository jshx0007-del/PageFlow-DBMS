const jwt = require('jsonwebtoken');
const config = require('../config');
const { query } = require('../db');
const { HttpError } = require('../utils/http');

const secret = config.required('JWT_SECRET');
if (secret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters.');

const sign = (user) => jwt.sign({ sub: String(user.user_id) }, secret, { expiresIn: config.jwtExpiresIn, algorithm: 'HS256' });

async function authenticate(req, res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) throw new HttpError(401, 'Please sign in.');
  let payload;
  try {
    payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
  } catch {
    throw new HttpError(401, 'Your session has expired. Please sign in again.');
  }
  // Role is read from the database on every request, so removed accounts lose access immediately.
  const [user] = await query(
    `SELECT u.user_id, u.username, u.role, u.member_id, u.staff_id, COALESCE(m.full_name, s.full_name) AS full_name, s.is_active
       FROM users u
       LEFT JOIN members m ON m.member_id = u.member_id
       LEFT JOIN staff s ON s.staff_id = u.staff_id
      WHERE u.user_id = ?`,
    [payload.sub]
  );
  if (!user) throw new HttpError(401, 'This account no longer exists.');
  const { is_active: active, ...safe } = user;
  if (user.role === 'STAFF' && !active) throw new HttpError(401, 'This staff account has been deactivated.');
  req.user = safe;
  next();
}

function librarianOnly(req, res, next) {
  if (req.user.role !== 'LIBRARIAN') throw new HttpError(403, 'Only librarians can do this.');
  next();
}

function staffOrLibrarian(req, res, next) {
  if (!['LIBRARIAN', 'STAFF'].includes(req.user.role)) throw new HttpError(403, 'Only library staff can do this.');
  next();
}

module.exports = { sign, authenticate, librarianOnly, staffOrLibrarian };
