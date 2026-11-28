const mysql = require('mysql2/promise');
const config = require('./config');

const pool = mysql.createPool({
  ...config.db,
  user: config.required('DB_USER'),
  password: config.required('DB_PASSWORD'),
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,     // DATE columns stay 'YYYY-MM-DD' (no timezone shifting)
  decimalNumbers: true,  // SUM() results arrive as numbers
});

/** Run a parameterized (server-side prepared) statement. */
async function query(sql, params = [], conn = pool) {
  const [rows] = await conn.execute(sql, params);
  return rows;
}

/**
 * Run `work(conn)` inside a transaction: COMMIT on success, ROLLBACK on any error.
 * Deadlocks and lock timeouts are retried, as InnoDB recommends.
 */
async function withTransaction(work, attempts = 3) {
  for (let attempt = 1; ; attempt += 1) {
    const conn = await pool.getConnection();
    try {
      await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await conn.beginTransaction();
      const result = await work(conn);
      await conn.commit();
      return result;
    } catch (err) {
      await conn.rollback().catch(() => {});
      const retryable = err.code === 'ER_LOCK_DEADLOCK' || err.code === 'ER_LOCK_WAIT_TIMEOUT';
      if (!retryable || attempt >= attempts) throw err;
    } finally {
      conn.release();
    }
  }
}

module.exports = { pool, query, withTransaction };
