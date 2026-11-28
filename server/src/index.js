const app = require('./app');
const config = require('./config');
const { query } = require('./db');

const server = app.listen(config.port, async (err) => {
  if (err) { console.error(`Could not start the server: ${err.message}`); process.exit(1); }
  console.log(`PageFlow API listening on http://localhost:${config.port}`);
  try {
    await query('SELECT 1');
    console.log(`Connected to MySQL database "${config.db.database}".`);
  } catch (e) {
    console.error(`MySQL connection failed: ${e.message}`);
  }
});
module.exports = server;
