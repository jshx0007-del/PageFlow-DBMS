// Staff role, activity tracking and the three-violation rule, against the real database.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');
const config = require('../src/config');
const app = require('../src/app');
const { pool } = require('../src/db');
const examples = require('../src/utils/examples');

let server, base, admin, librarian, student, staff, staffRow, member, books;
const tag = `staff${Date.now()}`;
const staffForm = { full_name: 'Sam Staff', email: `${tag}@example.edu`, phone: '+91 9000055555', password: 'Staff-pass-123' };

async function api(method, path, body, token) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
}
const L = (m, p, b) => api(m, p, b, librarian);
const T = (m, p, b) => api(m, p, b, staff);
const sql = async (text, params) => (await admin.query(text, params))[0];
const login = (username, password) => api('POST', '/auth/login', { username, password });
const violate = (who, over = {}) => who('POST', '/violations', { member_id: member.member_id, reason: 'OTHER', note: 'Test note', ...over });

before(async () => {
  admin = await mysql.createConnection({ ...config.db, user: process.env.DB_ADMIN_USER, password: process.env.DB_ADMIN_PASSWORD, dateStrings: true });
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
  librarian = (await login(process.env.SEED_LIBRARIAN_USERNAME, process.env.SEED_LIBRARIAN_PASSWORD)).body.token;
  student = (await login(process.env.SEED_STUDENT_EMAIL, process.env.SEED_STUDENT_PASSWORD)).body.token;
  staffRow = (await L('POST', '/staff', staffForm)).body;
  staff = (await login(staffForm.email, staffForm.password)).body.token;
  member = (await L('POST', '/members', { full_name: 'Strike Tester', email: `${tag}.m@example.edu`, phone: '+91 9000066666', membership_type: 'FACULTY' })).body;
  books = await sql('SELECT book_id FROM books WHERE available_copies > 0 ORDER BY book_id LIMIT 2');
});

after(async () => {
  await sql('DELETE FROM violations WHERE member_id = ?', [member.member_id]);
  const loans = await sql('SELECT book_id, status FROM borrow_records WHERE member_id = ?', [member.member_id]);
  for (const l of loans) if (l.status === 'ISSUED') await sql('UPDATE books SET available_copies = available_copies + 1 WHERE book_id = ?', [l.book_id]);
  await sql('DELETE FROM borrow_records WHERE member_id = ?', [member.member_id]);
  await sql('DELETE FROM members WHERE member_id = ?', [member.member_id]);
  await sql('DELETE FROM users WHERE staff_id = ?', [staffRow.staff_id]);
  await sql('DELETE FROM staff WHERE staff_id = ?', [staffRow.staff_id]);
  await admin.end();
  server.close();
  await pool.end();
});

test('only the librarian manages staff', async () => {
  assert.ok(staff, 'new staff account can sign in');
  assert.equal((await L('POST', '/staff', staffForm)).status, 409, 'duplicate email');
  assert.equal((await L('POST', '/staff', { ...staffForm, email: 'bad', password: 'x' })).status, 400);
  for (const [m, p] of [['GET', '/staff'], ['POST', '/staff'], ['PUT', `/staff/${staffRow.staff_id}`], ['PUT', `/staff/${staffRow.staff_id}/password`], ['PUT', `/staff/${staffRow.staff_id}/status`]]) {
    for (const token of [staff, student]) assert.equal((await api(m, p, m === 'GET' ? undefined : {}, token)).status, 403, `${m} ${p}`);
  }
});

test('staff cannot control members, accounts or deletions', async () => {
  const id = member.member_id;
  for (const [m, p] of [['POST', '/members'], ['PUT', `/members/${id}`], ['DELETE', `/members/${id}`], ['PUT', `/members/${id}/login`],
    ['DELETE', '/books/1'], ['GET', '/signups'], ['POST', '/signups/1/approve'], ['DELETE', '/signups/1'], ['POST', '/violations/1/clear']]) {
    assert.equal((await T(m, p, m === 'GET' ? undefined : {})).status, 403, `${m} ${p}`);
  }
  const list = await T('GET', '/members?q=Strike');
  assert.equal(list.status, 200);
  assert.equal(list.body.rows[0].has_login, undefined);
  assert.equal((await T('GET', `/members/${id}`)).body.has_login, undefined);
  for (const p of ['/violations', '/loans', '/members']) {
    assert.equal((await api(p === '/violations' ? 'POST' : 'GET', p, p === '/violations' ? {} : undefined, student)).status, 403, p);
  }
});

test('staff can add and edit books, and issue and return with their name recorded', async () => {
  const [book] = (await T('GET', '/books?pageSize=1')).body.rows;
  assert.equal((await T('PUT', `/books/${book.book_id}`, { ...book, total_copies: book.total_copies + 1 })).status, 200);
  assert.equal((await T('PUT', `/books/${book.book_id}`, book)).status, 200);
  assert.equal((await T('POST', '/books', {})).status, 400, 'allowed, but still validated');

  const loan = await T('POST', '/loans/issue', { member_id: member.member_id, book_id: books[0].book_id });
  assert.equal(loan.status, 201, JSON.stringify(loan.body));
  assert.equal(loan.body.issued_by_name, 'Sam Staff');
  const back = await L('POST', `/loans/${loan.body.borrow_id}/return`);
  assert.equal(back.body.returned_by_name, process.env.SEED_LIBRARIAN_USERNAME);
  const [old] = (await L('GET', '/loans?status=returned&q=Aarav')).body.rows;
  assert.equal(old.issued_by_name, null, 'earlier loans are not attributed');
});

test('violation rules', async () => {
  assert.equal((await violate(T, { note: '' })).status, 400);
  assert.equal((await violate(T, { reason: 'LATE_RETURN' })).status, 400);
  assert.equal((await violate(T, { reason: 'NOPE' })).status, 400);
  const [other] = await sql('SELECT borrow_id FROM borrow_records WHERE member_id <> ? LIMIT 1', [member.member_id]);
  assert.equal((await violate(T, { borrow_id: other.borrow_id })).status, 400, 'someone else\'s loan');
  const loan = await T('POST', '/loans/issue', { member_id: member.member_id, book_id: books[1].book_id });
  assert.equal((await violate(T, { reason: 'LATE_RETURN', borrow_id: loan.body.borrow_id })).status, 409, 'not late');
  await sql('UPDATE borrow_records SET issue_date = CURDATE() - INTERVAL 40 DAY, due_date = CURDATE() - INTERVAL 5 DAY WHERE borrow_id = ?', [loan.body.borrow_id]);
  assert.equal((await violate(T, { reason: 'LATE_RETURN', borrow_id: loan.body.borrow_id })).status, 201);
  assert.equal((await violate(T, { reason: 'LATE_RETURN', borrow_id: loan.body.borrow_id })).status, 409, 'no duplicate');
  assert.equal((await T('POST', `/loans/${loan.body.borrow_id}/return`)).status, 200);
});

test('three strikes block borrowing, even with simultaneous requests; librarian clears', async () => {
  const results = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => violate(n % 2 ? T : L, { note: `Incident ${n}` })));
  assert.equal(results.filter((r) => r.status === 201).length, 2, 'one already existed, so only two more fit');
  const detail = (await T('GET', `/members/${member.member_id}`)).body;
  assert.equal(detail.active_violations, 3);
  assert.ok(detail.violations.every((v) => v.recorded_by_name));

  const blocked = await T('POST', '/loans/issue', { member_id: member.member_id, book_id: books[0].book_id });
  assert.equal(blocked.status, 409);
  assert.match(blocked.body.error, /violations/);

  const target = detail.violations[0].violation_id;
  assert.equal((await T('POST', `/violations/${target}/clear`)).status, 403);
  assert.equal((await L('POST', `/violations/${target}/clear`)).status, 200);
  assert.equal((await L('POST', `/violations/${target}/clear`)).status, 409);
  assert.equal((await T('POST', '/loans/issue', { member_id: member.member_id, book_id: books[0].book_id })).status, 201);
  const after_ = (await T('GET', `/members/${member.member_id}`)).body;
  assert.equal(after_.violations.length, 3, 'cleared violations stay in the history');
  assert.equal((await L('DELETE', `/members/${member.member_id}`)).status, 409);
});

test('staff database access matches their role', async () => {
  for (const e of examples) assert.equal((await T('POST', '/playground/query', { sql: e.sql })).status, 200, e.title);
  assert.equal((await T('POST', '/playground/query', { sql: 'SELECT * FROM violations' })).status, 200);
  for (const t of ['users', 'staff', 'signup_requests']) {
    assert.equal((await T('POST', '/playground/query', { sql: `SELECT * FROM ${t}` })).status, 403, t);
    assert.equal((await T('GET', `/schema/tables/${t}`)).body.rows, null, t);
  }
  assert.ok((await T('GET', '/schema/tables/members')).body.rows.length > 0);
  assert.equal((await api('POST', '/playground/query', { sql: 'SELECT * FROM violations' }, student)).status, 403);
  assert.ok((await T('GET', '/dashboard')).body.recent.length > 0);
});

test('password reset and deactivation', async () => {
  assert.equal((await L('PUT', `/staff/${staffRow.staff_id}/password`, { password: 'Another-pass-456' })).status, 200);
  assert.equal((await login(staffForm.email, staffForm.password)).status, 401);
  assert.equal((await login(staffForm.email, 'Another-pass-456')).status, 200);
  const off = await L('PUT', `/staff/${staffRow.staff_id}/status`, { active: false });
  assert.equal(off.body.is_active, 0);
  assert.ok(off.body.books_issued >= 1, 'activity is kept');
  assert.equal((await T('GET', '/books')).status, 401, 'existing session stops working at once');
  assert.equal((await login(staffForm.email, 'Another-pass-456')).status, 401);
  await L('PUT', `/staff/${staffRow.staff_id}/status`, { active: true });
  assert.equal((await T('GET', '/books')).status, 200);
});
