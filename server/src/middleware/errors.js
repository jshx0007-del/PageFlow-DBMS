const DB_ERRORS = {
  ER_ROW_IS_REFERENCED_2: [409, 'This record is referenced by other records, so it cannot be deleted.'],
  ER_NO_REFERENCED_ROW_2: [400, 'A referenced record does not exist.'],
  ER_CHECK_CONSTRAINT_VIOLATED: [400, 'The database rejected a value that breaks a CHECK constraint.'],
  ER_DATA_TOO_LONG: [400, 'A value is too long.'],
  ECONNREFUSED: [503, 'The database is unavailable. Check that MySQL is running.'],
  ER_ACCESS_DENIED_ERROR: [503, 'The server could not sign in to MySQL. Check server/.env.'],
  PROTOCOL_CONNECTION_LOST: [503, 'The database connection was lost. Please try again.'],
};

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Request body is not valid JSON.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large.' });
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message, fields: err.fields });

  if (err.code === 'ER_DUP_ENTRY') {
    if (/uq_books_isbn/.test(err.message)) return res.status(409).json({ error: 'A book with this ISBN already exists.', fields: { isbn: 'This ISBN is already in the catalogue.' } });
    if (/uq_members_email|uq_staff_email|uq_users_username/.test(err.message)) return res.status(409).json({ error: 'This email address is already in use.', fields: { email: 'Already in use.' } });
    return res.status(409).json({ error: 'That record already exists.' });
  }
  const mapped = DB_ERRORS[err.code];
  if (mapped) return res.status(mapped[0]).json({ error: mapped[1] });

  console.error(err);
  return res.status(500).json({ error: 'Something went wrong on the server.' });
}
module.exports = errorHandler;
