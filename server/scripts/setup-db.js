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

const sqlFile = (name) => fs.readFileSync(path.join(__dirname, '..', '..', 'database', name), 'utf8');

async function main() {
  const reset = process.argv.includes('--reset');
  const db = config.db.database;
  const need = config.required;
  const host = process.env.DB_USER_HOST || 'localhost';
  for (const key of ['SEED_LIBRARIAN_PASSWORD', 'SEED_STUDENT_PASSWORD']) {
    if (checkPassword(need(key))) throw new Error(`${key}: ${checkPassword(process.env[key])}`);
  }
  const accounts = [
    ['DB_USER', 'DB_PASSWORD'],
    ['DB_PLAYGROUND_LIBRARIAN_USER', 'DB_PLAYGROUND_LIBRARIAN_PASSWORD'],
    ['DB_PLAYGROUND_STUDENT_USER', 'DB_PLAYGROUND_STUDENT_PASSWORD'],
  ].map(([u, p]) => ({ user: need(u), password: need(p) }));
  const adminName = process.env.DB_ADMIN_USER || 'root';
  // Setup drops and recreates these accounts, so never let them be an administrator account.
  const reserved = accounts.find((a) => /^(root|avnadmin|admin|mysql\..*)$/i.test(a.user));
  if (reserved) throw new Error(`"${reserved.user}" cannot be used as a PageFlow account name.`);
  if (new Set([adminName, ...accounts.map((a) => a.user)]).size !== 4) {
    throw new Error('The admin, application and two playground MySQL usernames must all be different.');
  }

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

    const [app, librarian, student] = accounts.map((a) => ({ ...a, id: `${admin.escape(a.user)}@${admin.escape(host)}` }));
    // Recreate the three PageFlow accounts so each starts with no privileges. This needs only
    // CREATE USER. (REVOKE ALL is refused by managed hosts that protect the `mysql` schema.)
    for (const a of [app, librarian, student]) {
      await admin.query(`DROP USER IF EXISTS ${a.id}`);
      await admin.query(`CREATE USER ${a.id} IDENTIFIED BY ${admin.escape(a.password)}`);
    }
    // In database-level grants `_` is a wildcard and must be escaped, except when the server
    // has partial_revokes enabled: then names are taken literally.
    const [[{ literal }]] = await admin.query('SELECT @@partial_revokes AS literal');
    const grantDb = Number(literal) ? db : db.replace(/_/g, '\\_');
    await admin.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON \`${grantDb}\`.* TO ${app.id}`);
    const catalogue = ['authors', 'publishers', 'categories', 'books'];
    for (const t of [...catalogue, 'members', 'borrow_records']) await admin.query(`GRANT SELECT ON \`${db}\`.\`${t}\` TO ${librarian.id}`);
    for (const t of catalogue) await admin.query(`GRANT SELECT ON \`${db}\`.\`${t}\` TO ${student.id}`);
    for (const a of [librarian, student]) await admin.query(`ALTER USER ${a.id} WITH MAX_USER_CONNECTIONS 5`);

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