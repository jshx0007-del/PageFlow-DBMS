// Sign-up with librarian approval, tested against the real database.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/config');
const app = require('../src/app');
const { pool, query } = require('../src/db');

let server, base, librarian, student;
const tag = `signup${Date.now()}`;
const form = (n, over = {}) => ({ full_name: 'Signup Tester', email: `${tag}.${n}@example.edu`, phone: '+91 9000022222', password: 'Sturdy-pass-1', ...over });

async function api(method, path, body, token) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
}
const login = (username, password) => api('POST', '/auth/login', { username, password });
const pendingFor = async (email) => (await api('GET', '/signups', undefined, librarian)).body.rows.filter((r) => r.email === email);

before(async () => {
  assert.ok(config.db.database);
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
  librarian = (await login(process.env.SEED_LIBRARIAN_USERNAME, process.env.SEED_LIBRARIAN_PASSWORD)).body.token;
  student = (await login(process.env.SEED_STUDENT_EMAIL, process.env.SEED_STUDENT_PASSWORD)).body.token;
});

after(async () => {
  await query('DELETE FROM signup_requests WHERE email LIKE ?', [`${tag}%`]);
  await query('DELETE FROM members WHERE email LIKE ?', [`${tag}%`]); // logins cascade
  server.close();
  await pool.end();
});

test('invalid sign-ups are rejected', async () => {
  const r = await api('POST', '/signups', { full_name: '', email: 'bad', phone: '1', password: 'short' });
  assert.equal(r.status, 400);
  assert.equal((await api('POST', '/signups', form('nopass', { password: undefined }))).status, 400);
});

test('a request cannot sign in until approved, and cannot choose a role', async () => {
  const data = form('a', { role: 'LIBRARIAN', membership_type: 'FACULTY' });
  assert.equal((await api('POST', '/signups', data)).status, 202);
  assert.equal((await login(data.email, data.password)).status, 401);

  // A second request for the same email gets the same reply and cannot replace the password.
  const again = await api('POST', '/signups', { ...data, password: 'Attacker-pass-9' });
  assert.equal(again.status, 202);
  const rows = await pendingFor(data.email);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].password_hash, undefined, 'hash is never sent to the browser');
  const id = rows[0].request_id;

  for (const [method, path] of [['GET', '/signups'], ['POST', `/signups/${id}/approve`], ['DELETE', `/signups/${id}`]]) {
    assert.equal((await api(method, path)).status, 401, `${method} without sign-in`);
    assert.equal((await api(method, path, undefined, student)).status, 403, `${method} as student`);
  }

  // Two clicks at once: exactly one approval.
  const results = await Promise.all([1, 2].map(() => api('POST', `/signups/${id}/approve`, undefined, librarian)));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 404]);

  const signedIn = await login(data.email, data.password);
  assert.equal(signedIn.status, 200);
  assert.equal(signedIn.body.user.role, 'STUDENT');
  assert.equal((await login(data.email, 'Attacker-pass-9')).status, 401);
  const [member] = await query('SELECT membership_type FROM members WHERE email = ?', [data.email]);
  assert.equal(member.membership_type, 'STUDENT');
  assert.equal((await pendingFor(data.email)).length, 0);
});

test('an existing member email looks the same to the visitor but creates nothing', async () => {
  const r = await api('POST', '/signups', form('b', { email: 'diya.patel@example.edu' }));
  assert.equal(r.status, 202);
  assert.equal((await pendingFor('diya.patel@example.edu')).length, 0);
});

test('rejecting removes the request and creates no account', async () => {
  const data = form('c');
  await api('POST', '/signups', data);
  const [row] = await pendingFor(data.email);
  assert.equal((await api('DELETE', `/signups/${row.request_id}`, undefined, librarian)).status, 204);
  assert.equal((await api('DELETE', `/signups/${row.request_id}`, undefined, librarian)).status, 404);
  assert.equal((await login(data.email, data.password)).status, 401);
});

test('approval changes nothing if the email was registered in the meantime', async () => {
  const data = form('d');
  await api('POST', '/signups', data);
  const [row] = await pendingFor(data.email);
  await query("INSERT INTO members (full_name, email, phone, membership_type) VALUES ('Desk Entry', ?, '+91 9000033333', 'STUDENT')", [data.email]);
  assert.equal((await api('POST', `/signups/${row.request_id}/approve`, undefined, librarian)).status, 409);
  assert.equal((await pendingFor(data.email)).length, 1);
  assert.equal((await login(data.email, data.password)).status, 401);
});
