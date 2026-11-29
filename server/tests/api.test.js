// Integration tests against the real MySQL database configured in server/.env.
// Run "npm run db:setup" first. Test records are removed afterwards.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');
const config = require('../src/config');
const app = require('../src/app');
const { pool } = require('../src/db');
const examples = require('../src/utils/examples');

let server, base, admin, librarian, student;
const stamp = Date.now();
const made = { books: [], members: [] };

async function api(method, path, { token, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
}
const L = (method, path, body) => api(method, path, { token: librarian, body });
const S = (method, path, body) => api(method, path, { token: student, body });
const sql = async (text, params) => (await admin.query(text, params))[0];

let isbnSeq = stamp % 100000000;
function newIsbn() {
  const stem = `9791${String(isbnSeq++).padStart(8, '0')}`;
  const sum = [...stem].reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0);
  return stem + ((10 - (sum % 10)) % 10);
}
const bookData = (over = {}) => ({ isbn: newIsbn(), title: `Test Book ${stamp}`, author_name: `Test Author ${stamp}`,
  publisher_name: `Test Publisher ${stamp}`, category_name: `Test Category ${stamp}`, publication_year: 2020, total_copies: 1, ...over });
async function makeBook(over) {
  const r = await L('POST', '/books', bookData(over));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  made.books.push(r.body.book_id);
  return r.body;
}
let memberSeq = 0;
async function makeMember(over = {}) {
  memberSeq += 1;
  const r = await L('POST', '/members', { full_name: 'Test Member', email: `test${stamp}.${memberSeq}@example.edu`, phone: '+91 9000000000', membership_type: 'STUDENT', ...over });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  made.members.push(r.body.member_id);
  return r.body;
}
const copies = async (id) => (await sql('SELECT total_copies t, available_copies a FROM books WHERE book_id = ?', [id]))[0];

before(async () => {
  admin = await mysql.createConnection({ ...config.db, user: process.env.DB_ADMIN_USER, password: process.env.DB_ADMIN_PASSWORD, dateStrings: true, decimalNumbers: true });
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
  librarian = (await api('POST', '/auth/login', { body: { username: process.env.SEED_LIBRARIAN_USERNAME, password: process.env.SEED_LIBRARIAN_PASSWORD } })).body.token;
  student = (await api('POST', '/auth/login', { body: { username: process.env.SEED_STUDENT_EMAIL, password: process.env.SEED_STUDENT_PASSWORD } })).body.token;
  assert.ok(librarian && student, 'both demo accounts can sign in');
});

after(async () => {
  for (const id of made.members) {
    await sql('DELETE FROM borrow_records WHERE member_id = ?', [id]);
    await sql('DELETE FROM members WHERE member_id = ?', [id]);
  }
  for (const id of made.books) await sql('DELETE FROM books WHERE book_id = ?', [id]);
  for (const t of ['authors', 'publishers', 'categories']) {
    const col = { authors: 'author_name', publishers: 'publisher_name', categories: 'category_name' }[t];
    await sql(`DELETE FROM ${t} WHERE ${col} LIKE ?`, [`Test % ${stamp}%`]);
  }
  await admin.end();
  server.close();
  await pool.end();
});

test('health check reports a database connection', async () => {
  assert.deepEqual((await api('GET', '/health')).body, { status: 'ok', database: 'connected' });
});

test('authentication and role-based access', async () => {
  assert.equal((await api('GET', '/books')).status, 401);
  assert.equal((await api('GET', '/books', { token: 'garbage' })).status, 401);
  assert.equal((await api('POST', '/auth/login', { body: { username: "' OR 1=1 -- ", password: 'x' } })).status, 401);
  assert.equal((await S('GET', '/books')).status, 200);
  for (const [m, p] of [['POST', '/books'], ['PUT', '/books/1'], ['DELETE', '/books/1'], ['GET', '/members'], ['GET', '/members/2'],
    ['GET', '/loans'], ['POST', '/loans/issue'], ['POST', '/loans/1/return']]) {
    assert.equal((await S(m, p, m === 'GET' ? undefined : {})).status, 403, `${m} ${p}`);
  }
  const me = await S('GET', '/members/me');
  assert.equal(me.body.email, process.env.SEED_STUDENT_EMAIL);
});

test('book CRUD, validation, search and injection safety', async () => {
  const bad = await L('POST', '/books', bookData({ isbn: '123', title: '', total_copies: -1 }));
  assert.equal(bad.status, 400);
  assert.ok(bad.body.fields.isbn && bad.body.fields.title && bad.body.fields.total_copies);
  const book = await makeBook({ total_copies: 3 });
  assert.equal(book.available_copies, 3);
  assert.equal((await L('POST', '/books', bookData({ isbn: book.isbn }))).status, 409);
  for (const q of [`q=${encodeURIComponent(`Test Author ${stamp}`)}`, `isbn=${book.isbn}`, `title=Test+Book+${stamp}`, `category=${book.category_id}`]) {
    assert.ok((await L('GET', `/books?${q}`)).body.rows.some((b) => b.book_id === book.book_id), q);
  }
  for (const q of ["' OR '1'='1", '%', '_______________________________________']) {
    assert.equal((await L('GET', `/books?q=${encodeURIComponent(q)}`)).body.total, 0, q);
  }
  assert.equal((await L('GET', '/books?sort=title;DROP TABLE books')).status, 200);
  const updated = await L('PUT', `/books/${book.book_id}`, { ...book, title: `Test Book ${stamp} v2`, total_copies: 5 });
  assert.equal(updated.body.available_copies, 5);
  assert.equal((await L('DELETE', `/books/${book.book_id}`)).status, 204);
  assert.equal((await L('GET', `/books/${book.book_id}`)).status, 404);
});

test('member CRUD, student login and cascade', async () => {
  assert.equal((await L('POST', '/members', { full_name: '', email: 'bad', phone: 'x', membership_type: 'VIP' })).status, 400);
  const m = await makeMember({ password: 'Sturdy-pass-1' });
  assert.equal(m.has_login, 1);
  assert.equal((await api('POST', '/auth/login', { body: { username: m.email, password: 'Sturdy-pass-1' } })).status, 200);
  assert.equal((await L('POST', '/members', { ...m, password: null })).status, 409);
  const upd = await L('PUT', `/members/${m.member_id}`, { ...m, full_name: 'Renamed Member', email: `renamed.${m.email}` });
  assert.equal(upd.body.full_name, 'Renamed Member');
  assert.equal((await api('POST', '/auth/login', { body: { username: `renamed.${m.email}`, password: 'Sturdy-pass-1' } })).status, 200);
  assert.ok((await L('GET', '/members?q=Renamed')).body.total >= 1);
  assert.equal((await L('DELETE', `/members/${m.member_id}`)).status, 204);
  assert.equal((await sql('SELECT COUNT(*) n FROM users WHERE member_id = ?', [m.member_id]))[0].n, 0);
});

test('issue and return keep inventory and history consistent', async () => {
  const book = await makeBook({ total_copies: 2 });
  const m = await makeMember();
  const issued = await L('POST', '/loans/issue', { book_id: book.book_id, member_id: m.member_id });
  assert.equal(issued.status, 201, JSON.stringify(issued.body));
  assert.equal(issued.body.display_status, 'ISSUED');
  assert.deepEqual(await copies(book.book_id), { t: 2, a: 1 });
  assert.equal((await L('POST', '/loans/issue', { book_id: book.book_id, member_id: m.member_id })).status, 409, 'no second copy');
  assert.equal((await L('PUT', `/books/${book.book_id}`, { ...book, total_copies: 0 })).status, 409, 'cannot drop below loans');
  assert.equal((await L('DELETE', `/books/${book.book_id}`)).status, 409);
  assert.equal((await L('DELETE', `/members/${m.member_id}`)).status, 409);
  const returned = await L('POST', `/loans/${issued.body.borrow_id}/return`);
  assert.equal(returned.body.status, 'RETURNED');
  assert.ok(returned.body.return_date);
  assert.deepEqual(await copies(book.book_id), { t: 2, a: 2 });
  assert.equal((await L('POST', `/loans/${issued.body.borrow_id}/return`)).status, 409, 'no double return');
  assert.deepEqual(await copies(book.book_id), { t: 2, a: 2 });
  assert.equal((await L('GET', `/members/${m.member_id}`)).body.history.length, 1);
});

test('unavailable books, due dates, limits and overdue rules', async () => {
  const none = await makeBook({ total_copies: 0 });
  const m = await makeMember({ membership_type: 'PUBLIC' });
  const refused = await L('POST', '/loans/issue', { book_id: none.book_id, member_id: m.member_id });
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /available/);
  const [a, b, c] = [await makeBook(), await makeBook(), await makeBook()];
  assert.equal((await L('POST', '/loans/issue', { book_id: a.book_id, member_id: m.member_id, due_date: '2000-01-01' })).status, 400);
  assert.equal((await L('POST', '/loans/issue', { book_id: a.book_id, member_id: m.member_id, due_date: '2026-02-31' })).status, 400);
  assert.deepEqual(await copies(a.book_id), { t: 1, a: 1 });
  const first = await L('POST', '/loans/issue', { book_id: a.book_id, member_id: m.member_id });
  await L('POST', '/loans/issue', { book_id: b.book_id, member_id: m.member_id });
  assert.match((await L('POST', '/loans/issue', { book_id: c.book_id, member_id: m.member_id })).body.error, /limit/);
  await sql('UPDATE borrow_records SET issue_date = CURDATE() - INTERVAL 20 DAY, due_date = CURDATE() - INTERVAL 6 DAY WHERE borrow_id = ?', [first.body.borrow_id]);
  const overdue = await L('GET', `/loans?status=overdue&q=${a.isbn}`);
  assert.equal(overdue.body.rows[0].display_status, 'OVERDUE');
  assert.equal(overdue.body.rows[0].days_late, 6);
  assert.match((await L('POST', '/loans/issue', { book_id: c.book_id, member_id: m.member_id })).body.error, /overdue/);
});

test('concurrent requests cannot lend the last copy twice', async () => {
  const book = await makeBook({ total_copies: 1 });
  const members = [];
  for (let i = 0; i < 8; i += 1) members.push(await makeMember());
  const results = await Promise.all(members.map((m) => L('POST', '/loans/issue', { book_id: book.book_id, member_id: m.member_id })));
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.equal(results.filter((r) => r.status === 409).length, 7);
  assert.deepEqual(await copies(book.book_id), { t: 1, a: 0 });
  const id = results.find((r) => r.status === 201).body.borrow_id;
  const returns = await Promise.all([1, 2, 3, 4].map(() => L('POST', `/loans/${id}/return`)));
  assert.equal(returns.filter((r) => r.status === 200).length, 1);
  assert.deepEqual(await copies(book.book_id), { t: 1, a: 1 });
});

test('a failed step rolls the whole return back', async () => {
  const book = await makeBook({ total_copies: 1 });
  const m = await makeMember();
  const loan = await L('POST', '/loans/issue', { book_id: book.book_id, member_id: m.member_id });
  await sql('UPDATE books SET available_copies = 1 WHERE book_id = ?', [book.book_id]); // corrupt on purpose
  assert.equal((await L('POST', `/loans/${loan.body.borrow_id}/return`)).status, 409);
  const [row] = await sql('SELECT status, return_date FROM borrow_records WHERE borrow_id = ?', [loan.body.borrow_id]);
  assert.deepEqual(row, { status: 'ISSUED', return_date: null });
});

test('MySQL itself enforces constraints and referential integrity', async () => {
  await assert.rejects(sql('UPDATE books SET available_copies = total_copies + 1 WHERE book_id = 1'), /chk_books_available/);
  await assert.rejects(sql("INSERT INTO borrow_records (book_id, member_id, due_date) VALUES (999999, 1, CURDATE())"), /foreign key/i);
  await assert.rejects(sql('DELETE FROM authors WHERE author_id = 1'), /foreign key/i);
  await assert.rejects(sql("UPDATE borrow_records SET status = 'RETURNED' WHERE status = 'ISSUED' LIMIT 1"), /chk_borrow_state/);
});

test('dashboard matches direct SQL; students see only their own transactions', async () => {
  const d = (await L('GET', '/dashboard')).body;
  const [x] = await sql(`SELECT (SELECT SUM(total_copies) FROM books) total_books, (SELECT SUM(available_copies) FROM books) available_books,
    (SELECT COUNT(*) FROM members) total_members,
    (SELECT COUNT(*) FROM borrow_records WHERE status='ISSUED' AND due_date < CURDATE()) overdue_books`);
  for (const k of Object.keys(x)) assert.equal(d.stats[k], x[k], k);
  assert.equal(d.trends.length, 12);
  assert.ok(d.popular.length > 0 && d.categories.length > 0);
  const mine = (await S('GET', '/dashboard')).body.recent;
  assert.ok(mine.every((r) => r.full_name === 'Aarav Sharma'));
});

test('schema explorer reflects the real database', async () => {
  const s = (await L('GET', '/schema')).body;
  assert.deepEqual(s.tables.map((t) => t.name).sort(), ['authors', 'books', 'borrow_records', 'categories', 'members', 'publishers', 'signup_requests', 'users']);
  const rel = s.relationships.map((r) => `${r.parentTable}.${r.parentColumn}>${r.childTable}.${r.childColumn} ${r.parentCardinality}:${r.childCardinality}`).sort();
  assert.deepEqual(rel, [
    'authors.author_id>books.author_id 1:0..N', 'books.book_id>borrow_records.book_id 1:0..N',
    'categories.category_id>books.category_id 1:0..N', 'members.member_id>borrow_records.member_id 1:0..N',
    'members.member_id>users.member_id 0..1:0..1', 'publishers.publisher_id>books.publisher_id 1:0..N',
  ]);
  const [{ n }] = await sql('SELECT COUNT(*) n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ?', [config.db.database]);
  assert.equal(s.tables.reduce((a, t) => a + t.columns.length, 0), n);
  assert.ok(s.tables.find((t) => t.name === 'books').checks.length >= 4);
  for (const t of s.tables) {
    const r = await L('GET', `/schema/tables/${t.name}`);
    assert.equal(r.status, 200, t.name);
    assert.match(r.body.ddl, /CREATE TABLE/);
    if (t.name !== 'signup_requests') assert.ok(r.body.rows.length > 0, t.name); // may be empty
  }
  assert.doesNotMatch(JSON.stringify((await L('GET', '/schema/tables/users')).body.rows), /\$2[aby]\$/);
  assert.equal((await S('GET', '/schema/tables/members')).body.rows, null);
  assert.equal((await L('GET', '/schema/tables/books;DROP')).status, 404);
});

test('SQL playground: every example runs for the roles that see it', async () => {
  for (const e of examples) {
    const r = await L('POST', '/playground/query', { sql: e.sql });
    assert.equal(r.status, 200, `${e.title}: ${r.body.error}`);
    assert.ok(r.body.rowCount > 0, e.title);
    if (!e.librarianOnly) assert.equal((await S('POST', '/playground/query', { sql: e.sql })).status, 200, e.title);
  }
});

test('SQL playground: limits and permissions', async () => {
  const dup = await L('POST', '/playground/query', { sql: 'SELECT a.author_id, b.author_id FROM authors a JOIN books b ON b.author_id = a.author_id LIMIT 2' });
  assert.deepEqual(dup.body.columns, ['author_id', 'author_id']);
  assert.equal(dup.body.rows[0].length, 2);
  for (const q of ['SELECT 1 FROM books a, books b, books c', 'SELECT 1 FROM books a, books b, books c LIMIT 100000']) {
    const big = await L('POST', '/playground/query', { sql: q });
    assert.equal(big.body.rowCount, 500);
    assert.equal(big.body.truncated, true);
  }
  assert.equal((await L('POST', '/playground/query', { sql: 'SELECT * FROM users' })).status, 403);
  assert.equal((await S('POST', '/playground/query', { sql: 'SELECT * FROM members' })).status, 403);
  assert.equal((await S('POST', '/playground/query', { sql: 'SELECT (SELECT email FROM members LIMIT 1) FROM books' })).status, 403);
  assert.equal((await L('POST', '/playground/query', { sql: 'DELETE FROM books' })).status, 400);
  assert.match((await L('POST', '/playground/query', { sql: 'SELECT nope FROM books' })).body.error, /Unknown column/);
  const slow = await L('POST', '/playground/query', { sql: 'SELECT COUNT(*) FROM borrow_records a, borrow_records b, borrow_records c, borrow_records d, borrow_records e WHERE a.borrow_id + b.borrow_id + c.borrow_id + d.borrow_id + e.borrow_id = -1' });
  assert.equal(slow.status, 400);
  assert.match(slow.body.error, /longer than/);
});

test('read-only MySQL accounts cannot write even without the app guard', async () => {
  const ro = await mysql.createConnection({ ...config.db, user: process.env.DB_PLAYGROUND_LIBRARIAN_USER, password: process.env.DB_PLAYGROUND_LIBRARIAN_PASSWORD });
  for (const q of ['DELETE FROM borrow_records', 'UPDATE books SET title = 1', 'DROP TABLE books', 'SELECT password_hash FROM users']) {
    await assert.rejects(ro.query(q), /denied/, q);
  }
  await ro.end();
});

test('staff role permissions and librarian staff management', async () => {
  // Student cannot access /staff
  assert.equal((await S('GET', '/staff')).status, 403);
  assert.equal((await S('POST', '/staff', { username: `staff.${stamp}`, password: 'Sturdy-pass-1' })).status, 403);

  // Librarian creates a staff account
  const username = `staff.${stamp}`;
  const created = await L('POST', '/staff', { username, password: 'Sturdy-pass-1' });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.role, 'STAFF');
  assert.equal(created.body.password_hash, undefined);
  const staffId = created.body.user_id;

  // Duplicate username is rejected
  assert.equal((await L('POST', '/staff', { username, password: 'Sturdy-pass-1' })).status, 409);

  // Staff can sign in
  const loginRes = await api('POST', '/auth/login', { body: { username, password: 'Sturdy-pass-1' } });
  assert.equal(loginRes.status, 200);
  const staffToken = loginRes.body.token;
  const ST = (method, path, body) => api(method, path, { token: staffToken, body });

  // Staff cannot manage staff accounts
  assert.equal((await ST('GET', '/staff')).status, 403);
  assert.equal((await ST('POST', '/staff', { username: `staff2.${stamp}`, password: 'Sturdy-pass-1' })).status, 403);
  assert.equal((await ST('DELETE', `/staff/${staffId}`)).status, 403);

  // Staff can handle inventory (books), members/student logins, sign-ups, and loans
  const staffBook = await ST('POST', '/books', bookData({ total_copies: 2 }));
  assert.equal(staffBook.status, 201, JSON.stringify(staffBook.body));
  made.books.push(staffBook.body.book_id);

  const staffMember = await ST('POST', '/members', {
    full_name: 'Staff Created Student',
    email: `staffstu${stamp}@example.edu`,
    phone: '+91 9000011111',
    membership_type: 'STUDENT',
    password: 'Sturdy-pass-1',
  });
  assert.equal(staffMember.status, 201, JSON.stringify(staffMember.body));
  made.members.push(staffMember.body.member_id);

  const issued = await ST('POST', '/loans/issue', { book_id: staffBook.body.book_id, member_id: staffMember.body.member_id });
  assert.equal(issued.status, 201, JSON.stringify(issued.body));
  const returned = await ST('POST', `/loans/${issued.body.borrow_id}/return`);
  assert.equal(returned.status, 200);
  assert.equal((await ST('GET', '/signups')).status, 200);

  // Librarian updates staff password and then removes staff account
  const updated = await L('PUT', `/staff/${staffId}`, { username, password: 'Sturdy-pass-2' });
  assert.equal(updated.status, 200);
  assert.equal((await api('POST', '/auth/login', { body: { username, password: 'Sturdy-pass-2' } })).status, 200);
  assert.equal((await L('DELETE', `/staff/${staffId}`)).status, 204);
  assert.equal((await ST('GET', '/books')).status, 401);
});
