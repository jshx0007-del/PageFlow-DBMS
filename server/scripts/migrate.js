// Brings an existing database up to the current schema WITHOUT deleting data.
// Every step is safe to run again. Use --env=<file> to choose the settings file.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('../src/config');
const { PLAYGROUND } = require('../src/utils/access');
const { readAccount, accountId, grantPlayground } = require('./accounts');

/** If the staff playground account is not configured yet, add it to the settings file. */
function ensureStaffSettings() {
  if (process.env.DB_PLAYGROUND_STAFF_USER && process.env.DB_PLAYGROUND_STAFF_PASSWORD) return false;
  const values = {
    DB_PLAYGROUND_STAFF_USER: process.env.DB_PLAYGROUND_STAFF_USER || 'pageflow_ro_staff',
    DB_PLAYGROUND_STAFF_PASSWORD: `Pf1!${crypto.randomBytes(24).toString('base64url')}`,
  };
  let text = fs.readFileSync(config.envFile, 'utf8');
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${value}`;
    const pattern = new RegExp(`^${key}=.*$`, 'm');
    text = pattern.test(text) ? text.replace(pattern, () => line) : `${text.replace(/\n*$/, '\n')}${line}\n`;
    process.env[key] = value;
  }
  fs.writeFileSync(config.envFile, text);
  return true;
}

async function main() {
  const db = config.db.database;
  const added = ensureStaffSettings();
  const admin = await mysql.createConnection({
    ...config.db,
    user: process.env.DB_ADMIN_USER || 'root',
    password: process.env.DB_ADMIN_PASSWORD || '',
    multipleStatements: true,
  });
  try {
    const dir = path.join(__dirname, '..', '..', 'database', 'migrations');
    for (const file of fs.readdirSync(dir).filter((f) => /\.(sql|js)$/.test(f)).sort()) {
      if (file.endsWith('.sql')) await admin.query(fs.readFileSync(path.join(dir, file), 'utf8'));
      else await require(path.join(dir, file))(admin, db);
      console.log(`Applied ${file}`);
    }

    // Create the staff account, and give existing accounts access to the new tables.
    const staff = readAccount('DB_PLAYGROUND_STAFF_USER', 'DB_PLAYGROUND_STAFF_PASSWORD', config.required);
    const id = accountId(admin, staff.user);
    await admin.query(`CREATE USER IF NOT EXISTS ${id} IDENTIFIED BY ${admin.escape(staff.password)}`);
    await admin.query(`ALTER USER ${id} IDENTIFIED BY ${admin.escape(staff.password)}`);
    await grantPlayground(admin, db, 'STAFF', staff.user);
    const librarian = config.required(`${PLAYGROUND.LIBRARIAN.prefix}_USER`);
    await grantPlayground(admin, db, 'LIBRARIAN', librarian);

    console.log('Database is up to date.');
    if (added) console.log(`Added DB_PLAYGROUND_STAFF_USER and DB_PLAYGROUND_STAFF_PASSWORD to ${path.basename(config.envFile)}.`);
  } finally {
    await admin.end();
  }
}

main().catch((err) => {
  console.error(`Migration failed: ${err.message || err.code}`);
  process.exit(1);
});
