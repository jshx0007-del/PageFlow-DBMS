/*
 * Creates the database, tables, sample data, MySQL accounts (least privilege)
 * and the two demo logins. Safe by default: refuses to overwrite existing data
 * unless run with --reset.
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const config = require('../src/config');
const { checkPassword } = require('../src/utils/validate');
const { PLAYGROUND } = require('../src/utils/access');
const { readAccount, accountId, grantPlayground } = require('./accounts');

const sqlFile = (name) => fs.readFileSync(path.join(__dirname, '..', '..', 'database', name), 'utf8');

async function main() {
  const reset = process.argv.includes('--reset');
  const db = config.db.database;
  const need = config.required;
  for (const key of ['SEED_LIBRARIAN_PASSWORD', 'SEED_STUDENT_PASSWORD']) {
    if (checkPassword(need(key))) throw new Error(`${key}: ${checkPassword(process.env[key])}`);
  }
  // Setup drops and recreates these accounts, so readAccount refuses administrator names.
  const accounts = ['DB', ...Object.values(PLAYGROUND).map((p) => p.prefix)]
    .map((prefix) => readAccount(`${prefix}_USER`, `${prefix}_PASSWORD`, need));
  if (new Set(accounts.map((a) => a.user)).size !== accounts.length) {
    throw new Error('The application and playground MySQL usernames must all be different.');
  }
  const adminName = process.env.DB_ADMIN_USER || 'root';

  const admin = await mysql.createConnection({
    host: config.db.host, port: config.db.port, ssl: config.db.ssl, user: adminName,
    password: process.env.DB_ADMIN_PASSWORD || '', multipleStatements: true,
  });
  try {
    const [existing] = await admin.query('SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?', [db]);
    if (existing[0].n > 0 && !reset) {
      throw new Error(`Database "${db}" already has tables. Run "npm run db:reset" to DELETE it and start again.`);
    }
    if (reset) await admin.query(`DROP DATABASE IF EXISTS \`${db}\``);
    await admin.query(`CREATE DATABASE IF NOT EXISTS \`${db}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
    await admin.query(`USE \`${db}\``);
    await admin.query(sqlFile('schema.sql'));
    await admin.query(sqlFile('seed.sql'));

    await admin.execute(
      "INSERT INTO users (username, password_hash, role) VALUES (?, ?, 'LIBRARIAN')",
      [(process.env.SEED_LIBRARIAN_USERNAME || 'librarian').toLowerCase(), await bcrypt.hash(process.env.SEED_LIBRARIAN_PASSWORD, 12)]
    );
    const email = (process.env.SEED_STUDENT_EMAIL || 'aarav.sharma@example.edu').toLowerCase();
    const [members] = await admin.execute("SELECT member_id FROM members WHERE email = ? AND membership_type = 'STUDENT'", [email]);
    if (!members.length) throw new Error(`SEED_STUDENT_EMAIL (${email}) is not a student in seed.sql.`);
    await admin.execute(
      "INSERT INTO users (username, password_hash, role, member_id) VALUES (?, ?, 'STUDENT', ?)",
      [email, await bcrypt.hash(process.env.SEED_STUDENT_PASSWORD, 12), members[0].member_id]
    );

    // Recreate the PageFlow accounts so each starts with no privileges. This needs only
    // CREATE USER. (REVOKE ALL is refused by managed hosts that protect the `mysql` schema.)
    for (const a of accounts) {
      const id = accountId(admin, a.user);
      await admin.query(`DROP USER IF EXISTS ${id}`);
      await admin.query(`CREATE USER ${id} IDENTIFIED BY ${admin.escape(a.password)}`);
    }
    // In database-level grants `_` is a wildcard and must be escaped, except when the server
    // has partial_revokes enabled: then names are taken literally.
    const [[{ literal }]] = await admin.query('SELECT @@partial_revokes AS literal');
    const grantDb = Number(literal) ? db : db.replace(/_/g, '\\_');
    const [app, ...playgroundAccounts] = accounts;
    await admin.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON \`${grantDb}\`.* TO ${accountId(admin, app.user)}`);
    const roles = Object.keys(PLAYGROUND);
    for (const [i, a] of playgroundAccounts.entries()) await grantPlayground(admin, db, roles[i], a.user);

    console.log(`Database "${db}" is ready.`);
    console.log(`Librarian sign-in: ${process.env.SEED_LIBRARIAN_USERNAME || 'librarian'}   (password: SEED_LIBRARIAN_PASSWORD in server/.env)`);
    console.log(`Student sign-in:   ${email}   (password: SEED_STUDENT_PASSWORD in server/.env)`);
  } finally {
    await admin.end();
  }
}

main().catch((err) => {
  console.error(`Setup failed: ${err.message || err.code}`);
  process.exit(1);
});
