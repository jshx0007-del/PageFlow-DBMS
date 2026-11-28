// Applies database/migrations/*.sql to an existing database WITHOUT deleting data.
// Each migration is written so that running it again is harmless.
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('../src/config');

async function main() {
  const dir = path.join(__dirname, '..', '..', 'database', 'migrations');
  const admin = await mysql.createConnection({
    ...config.db,
    user: process.env.DB_ADMIN_USER || 'root',
    password: process.env.DB_ADMIN_PASSWORD || '',
    multipleStatements: true,
  });
  try {
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      await admin.query(fs.readFileSync(path.join(dir, file), 'utf8'));
      console.log(`Applied ${file}`);
    }
    console.log('Database is up to date.');
  } finally {
    await admin.end();
  }
}

main().catch((err) => {
  console.error(`Migration failed: ${err.message || err.code}`);
  process.exit(1);
});
