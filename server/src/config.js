const fs = require('fs');
const path = require('path');
// Settings come from server/.env. Scripts accept --env=<file> (e.g. --env=.env.cloud) to use another file.
// Variables already set by the host (such as on Render) take priority over the file.
const serverDir = path.join(__dirname, '..');
const envArg = process.argv.find((a) => a.startsWith('--env='));
const envFile = path.resolve(serverDir, envArg ? envArg.slice(6) : '.env');
if (envArg && !fs.existsSync(envFile)) throw new Error(`Settings file not found: ${envFile}`);
require('dotenv').config({ path: envFile, quiet: true });

function required(name) {
  const value = process.env[name];
  if (!value || value.startsWith('change-me')) {
    throw new Error(`Missing environment variable ${name}. Run "npm run env:init" and edit server/.env.`);
  }
  return value;
}

const db = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME || 'pageflow',
};
// Hosted databases need an encrypted connection with certificate verification.
if (process.env.DB_SSL === 'true') {
  db.ssl = { rejectUnauthorized: true };
  if (process.env.DB_SSL_CA_FILE) db.ssl.ca = fs.readFileSync(path.resolve(serverDir, process.env.DB_SSL_CA_FILE), 'utf8');
}
if (!/^[A-Za-z0-9_]+$/.test(db.database)) throw new Error('DB_NAME may only contain letters, digits and underscores.');

module.exports = {
  envFile,
  required,
  db,
  port: Number(process.env.PORT || 5000),
  trustProxy: Number(process.env.TRUST_PROXY || 0), // number of reverse proxies in front of the app
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim()),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
};
