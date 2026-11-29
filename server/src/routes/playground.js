const router = require('express').Router();
const mysql = require('mysql2');
const rateLimit = require('express-rate-limit');
const config = require('../config');
const { HttpError } = require('../utils/http');
const { checkQuery } = require('../utils/sqlGuard');
const EXAMPLES = require('../utils/examples');

const MAX_ROWS = 500;
const MAX_CELL = 1000;
const TIMEOUT_MS = 3000;

const ACCOUNTS = {
  LIBRARIAN: {
    prefix: 'DB_PLAYGROUND_LIBRARIAN',
    tables: ['authors', 'publishers', 'categories', 'books', 'members', 'borrow_records'],
  },
  STUDENT: { prefix: 'DB_PLAYGROUND_STUDENT', tables: ['authors', 'publishers', 'categories', 'books'] },
};
for (const a of Object.values(ACCOUNTS)) {
  config.required(`${a.prefix}_USER`);
  config.required(`${a.prefix}_PASSWORD`);
}

const cell = (v) => {
  if (v === null) return null;
  if (Buffer.isBuffer(v)) return `0x${v.subarray(0, 64).toString('hex')}`;
  const out = typeof v === 'object' ? JSON.stringify(v) : v;
  return typeof out === 'string' && out.length > MAX_CELL ? `${out.slice(0, MAX_CELL)}…` : out;
};

/** Execute on a fresh, restricted, read-only connection that is discarded afterwards. */
function runReadOnly(account, sql) {
  const conn = mysql.createConnection({
    ...config.db,
    user: process.env[`${account.prefix}_USER`],
    password: process.env[`${account.prefix}_PASSWORD`],
    multipleStatements: false,
    dateStrings: true,
    supportBigNumbers: true,
    flags: ['-LOCAL_FILES'],
  });
  return new Promise((resolve, reject) => {
    let done = false;
    let columns = [];
    const rows = [];
    const finish = (err, truncated = false) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      conn.destroy();
      if (err) reject(err);
      else resolve({ columns, rows, truncated });
    };
    const timer = setTimeout(() => finish(Object.assign(new Error('timeout'), { errno: 3024 })), TIMEOUT_MS + 2000);
    conn.on('error', (e) => finish(e));
    conn.query(
      `SET SESSION max_execution_time = ${TIMEOUT_MS}, SESSION sql_select_limit = ${MAX_ROWS + 1}, SESSION transaction_read_only = 1`,
      (setupError) => {
        if (setupError) return finish(setupError);
        // rowsAsArray keeps duplicate column names (e.g. two "author_id" columns in a JOIN).
        const q = conn.query({ sql, rowsAsArray: true });
        q.on('error', (e) => finish(e));
        q.on('fields', (fields) => { columns = (fields || []).map((f) => f.name); });
        q.on('result', (row) => {
          if (done) return;
          if (rows.length >= MAX_ROWS) finish(null, true);
          else rows.push(row.map(cell));
        });
        q.on('end', () => finish(null));
        return undefined;
      }
    );
  });
}

const isPrivileged = (role) => role === 'LIBRARIAN' || role === 'STAFF';

router.get('/examples', (req, res) => {
  const privileged = isPrivileged(req.user.role);
  const account = ACCOUNTS[privileged ? 'LIBRARIAN' : 'STUDENT'];
  res.json({
    examples: EXAMPLES.filter((e) => privileged || !e.librarianOnly),
    tables: account.tables,
    maxRows: MAX_ROWS,
    timeoutMs: TIMEOUT_MS,
  });
});

const limiter = rateLimit({
  windowMs: 60 * 1000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false,
  keyGenerator: (req) => `user-${req.user.user_id}`,
  message: { error: 'Query limit reached. Wait a minute and try again.' },
});

router.post('/query', limiter, async (req, res) => {
  const sql = req.body?.sql;
  const verdict = checkQuery(sql);
  if (!verdict.ok) throw new HttpError(400, verdict.reason);
  const account = ACCOUNTS[isPrivileged(req.user.role) ? 'LIBRARIAN' : 'STUDENT'];
  const started = process.hrtime.bigint();
  try {
    const result = await runReadOnly(account, sql);
    const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
    res.json({ ...result, rowCount: result.rows.length, durationMs: Math.round(durationMs * 10) / 10 });
  } catch (err) {
    if (err.errno === 3024) throw new HttpError(400, `The query took longer than ${TIMEOUT_MS / 1000} seconds and was stopped.`);
    if (['ER_TABLEACCESS_DENIED_ERROR', 'ER_COLUMNACCESS_DENIED_ERROR', 'ER_DBACCESS_DENIED_ERROR', 'ER_SPECIFIC_ACCESS_DENIED_ERROR', 'ER_PROCACCESS_DENIED_ERROR'].includes(err.code)) {
      throw new HttpError(403, `MySQL denied access. Your role can query: ${account.tables.join(', ')}.`);
    }
    if (err.code === 'ER_ACCESS_DENIED_ERROR') throw err;
    if (err.sqlMessage) throw new HttpError(400, `MySQL error: ${err.sqlMessage}`);
    throw err;
  }
});

module.exports = router;
