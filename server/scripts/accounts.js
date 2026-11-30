// Creates the restricted MySQL accounts. Shared by db:setup and db:migrate.
const { PLAYGROUND } = require('../src/utils/access');

const RESERVED = /^(root|avnadmin|admin|mysql\..*)$/i;

/** Read an account from the environment and refuse names that must never be dropped. */
function readAccount(prefixUser, prefixPassword, required) {
  const account = { user: required(prefixUser), password: required(prefixPassword) };
  const adminName = process.env.DB_ADMIN_USER || 'root';
  if (RESERVED.test(account.user) || account.user === adminName) {
    throw new Error(`"${account.user}" cannot be used as a PageFlow account name.`);
  }
  return account;
}

const accountId = (admin, user) => `${admin.escape(user)}@${admin.escape(process.env.DB_USER_HOST || 'localhost')}`;

/** Grant SELECT on exactly the tables a playground role is allowed to read. */
async function grantPlayground(admin, db, role, user) {
  const id = accountId(admin, user);
  for (const table of PLAYGROUND[role].tables) await admin.query(`GRANT SELECT ON \`${db}\`.\`${table}\` TO ${id}`);
  await admin.query(`ALTER USER ${id} WITH MAX_USER_CONNECTIONS 5`);
}

module.exports = { readAccount, accountId, grantPlayground };
