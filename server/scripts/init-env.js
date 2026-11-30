// Creates server/.env from .env.example, filling every secret with a random value.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.join(__dirname, '..');
const target = path.join(root, '.env');
if (fs.existsSync(target)) {
  console.log('server/.env already exists; leaving it unchanged.');
  process.exit(0);
}
const rand = (n) => crypto.randomBytes(n).toString('base64url');
const env = fs.readFileSync(path.join(root, '.env.example'), 'utf8')
  .replace(/^(JWT_SECRET)=.*$/m, `$1=${rand(48)}`)
  .replace(/^(DB_PASSWORD|DB_PLAYGROUND_LIBRARIAN_PASSWORD|DB_PLAYGROUND_STAFF_PASSWORD|DB_PLAYGROUND_STUDENT_PASSWORD)=.*$/gm, (_, k) => `${k}=Pf1!${rand(18)}`)
  .replace(/^(SEED_LIBRARIAN_PASSWORD|SEED_STUDENT_PASSWORD)=.*$/gm, (_, k) => `${k}=Pf1!${rand(9)}`);
fs.writeFileSync(target, env, { mode: 0o600 });
console.log('Created server/.env with random secrets.');
console.log('Next: set DB_ADMIN_PASSWORD in server/.env, then run "npm run db:setup".');
console.log('Your sign-in passwords are SEED_LIBRARIAN_PASSWORD and SEED_STUDENT_PASSWORD in that file.');
