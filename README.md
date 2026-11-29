# PageFlow — Library Management System

React → Axios → Express REST API → MySQL2 → MySQL 8.

| Section | What it does |
|---|---|
| Dashboard | Live SQL statistics, 12-month borrowing trends, popular books, category stock, recent transactions. Refreshes every 30 s. |
| Books | Create, read, update, delete; search by title, author, ISBN or category; filters, sorting, pagination. |
| Members | CRUD, search, membership types, borrowing history, student logins. |
| Sign-up | Students request an account; a librarian approves or rejects it. |
| Issue & Return | Transactional issue and return, due dates, overdue detection, full history. |
| Database Explorer | React Flow ER diagram built live from `INFORMATION_SCHEMA`; table structure, sample rows, constraints, DDL. |
| SQL Playground | Read-only queries with examples (JOIN, GROUP BY, ORDER BY, aggregates, subqueries). |

## Requirements

* **Node.js** 20.19+ or 22.12+
* **MySQL 8.0.16+** (older versions ignore CHECK constraints).
  **MariaDB is not supported**, and XAMPP ships MariaDB, so install MySQL itself.

## Setup

Run these from the project folder.

**1. Install dependencies**
```bash
npm run install:all
```

**2. Create the configuration file**
```bash
npm run env:init
```
This writes `server/.env` with random passwords and a random JWT secret.

**3. Enter your MySQL admin login** in `server/.env` (`DB_ADMIN_USER`, `DB_ADMIN_PASSWORD`). It is used only by the setup script. Put the password in double quotes if it contains `#` or spaces.

On Ubuntu/Debian, MySQL's `root` usually signs in through the system socket and cannot be used here. Create an admin account first (`sudo mysql`):
```sql
CREATE USER 'pf_admin'@'localhost' IDENTIFIED BY 'Choose-A-Strong-Password1!';
GRANT ALL PRIVILEGES ON *.* TO 'pf_admin'@'localhost' WITH GRANT OPTION;
```

If MySQL runs in Docker or on another machine, also set `DB_HOST` and `DB_USER_HOST=%`.

**4. Create the database**
```bash
npm run db:setup
```
This creates the tables, loads the sample data, creates three limited MySQL accounts and two sign-ins.
**Upgrading a database created before sign-up was added?** Run `npm run db:migrate` instead; it keeps your data.

It will not overwrite existing tables. `npm run db:reset` **deletes the database** and rebuilds it.

**5. Run**
```bash
npm run dev
```
Open <http://localhost:5173>. The API runs on port 5000. (On macOS, AirPlay may occupy port 5000. If so, set `PORT=5001` in `server/.env`, and copy `client/.env.example` to `client/.env` with `API_PROXY_TARGET=http://localhost:5001`.)

**Single-server production build:** `npm run build && npm start`, then open <http://localhost:5000>. Put it behind HTTPS before exposing it to a network.

### Signing in

| Role | Username | Password (in `server/.env`) |
|---|---|---|
| Librarian | `librarian` | `SEED_LIBRARIAN_PASSWORD` |
| Student | `aarav.sharma@example.edu` | `SEED_STUDENT_PASSWORD` |

New students can also choose **Create an account** on the sign-in page. The account works only after a librarian approves it under **Sign-up Requests**. Email addresses are not verified, so confirm the student's identity before approving. A public request for an email that is already registered gets the same reply but creates nothing.

To choose your own passwords, edit those values **before** step 4. Librarians can create or reset student logins from a member's page.

## Deploying (Render + hosted MySQL)

Express serves the built React app, so one web service plus one MySQL database is enough.

1. **Database:** create a MySQL service (for example Aiven's free plan). Download its CA certificate as `server/ca.pem`.
2. **Cloud settings:** copy `server/.env` to `server/.env.cloud`. Set `DB_HOST`, `DB_PORT`, `DB_ADMIN_USER`, `DB_ADMIN_PASSWORD` to the provider's values, plus `DB_NAME=pageflow`, `DB_USER_HOST=%`, `DB_SSL=true`, `DB_SSL_CA_FILE=ca.pem`.
3. **Initialize once:** `npm run db:setup --prefix server -- --env=.env.cloud`
4. **Code:** push to a private GitHub repository. `.gitignore` excludes `.env*` (except examples) and `*.pem`.
5. **Render web service:** build command `npm run install:all && npm run build`, start command `npm start`, health check path `/api/health`.
6. **Render environment:** `NODE_VERSION=22`, `TRUST_PROXY=1`, `JWT_SECRET`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_SSL=true`, `DB_SSL_CA_FILE=/etc/secrets/ca.pem`, `DB_USER`, `DB_PASSWORD`, and the four `DB_PLAYGROUND_*` values. Add `ca.pem` as a Secret File. Do not add admin or seed credentials, and do not set `NODE_ENV=production` (the build needs development dependencies).

## Roles

| Capability | Librarian | Staff | Student |
|---|:--:|:--:|:--:|
| Dashboard totals and charts | ✓ | ✓ | ✓ (own transactions only) |
| Browse books | ✓ | ✓ | ✓ |
| Change books, manage members, approve sign-ups, issue and return | ✓ | ✓ | – |
| Manage staff accounts | ✓ | – | – |
| Own borrowing history | – | – | ✓ |
| ER diagram and table structure | ✓ | ✓ | ✓ |
| Sample rows and SQL Playground | six library tables (explorer also shows `users`, hashes hidden) | six library tables (explorer also shows `users`, hashes hidden) | catalogue tables only |

Permissions are enforced by the API. In the playground, MySQL grants enforce them as well.

## Database design

Files: [`database/schema.sql`](database/schema.sql) and [`database/seed.sql`](database/seed.sql).

The six requested tables are implemented with the requested columns. There are two additions. **`users`** is needed for authentication (bcrypt hash, role, optional link to a member). **`signup_requests`** holds pending sign-ups until a librarian decides; it has no foreign keys because no member exists yet. Both appear in the ER diagram because they are part of the real schema.

| Parent → child | Cardinality | On delete |
|---|---|---|
| authors → books | 1 : 0..N | RESTRICT |
| publishers → books | 1 : 0..N | RESTRICT |
| categories → books | 1 : 0..N | RESTRICT |
| books → borrow_records | 1 : 0..N | RESTRICT |
| members → borrow_records | 1 : 0..N | RESTRICT |
| members → users | 0..1 : 0..1 | CASCADE |

* **Normalization:** author, publisher and category names are stored once and referenced by key. Non-key columns describe their own table's key (3NF). Each book has one author, as the specified schema requires; co-authors would need a `book_authors` junction table.
* **One deliberate redundancy:** `available_copies` could be calculated from open loans. It is stored because the specification asks for it. Application transactions keep it in step, a CHECK keeps it between 0 and `total_copies`, and a test covers it. Manual SQL edits could still make it disagree with the loans.
* **Overdue is derived** (`status = 'ISSUED' AND due_date < CURRENT_DATE`), so `status` stores only `ISSUED` or `RETURNED` and never goes stale.
* **CHECK constraints** cover ISBN shape, year range, copy counts, date order, and agreement between `status` and `return_date`. ISBN check digits are validated by the application.
* **History is preserved:** books and members with loans cannot be deleted. To withdraw a book, lower its total copies to the number on loan, or 0.
* **Dates** come from `CURRENT_DATE` on the MySQL server, so set the server's time zone to the library's.

### Transactions

**Issue** (`server/src/routes/loans.js`): `BEGIN` → lock the member and book rows (`SELECT … FOR UPDATE`) → check availability and lending rules → decrement `available_copies` → insert the loan → `COMMIT`.

**Return:** `BEGIN` → lock the loan → reject if already returned → mark it returned → increment `available_copies` → `COMMIT`.

Any failure rolls back every step. Deadlocks and lock timeouts are retried. The tests send 8 simultaneous requests for the last copy and confirm that exactly one succeeds.

### Lending rules

| Membership | Max loans | Default period |
|---|--:|--:|
| Student | 3 | 14 days |
| Faculty | 8 | 30 days |
| Public | 2 | 14 days |
| Premium | 5 | 21 days |

A member with an overdue book, or one who already holds the same title, cannot borrow it. Due dates may be 1–90 days ahead. These values are my defaults; change them in `server/src/utils/policy.js`.

## Security

* Values in application queries are bound through prepared statements (`execute`). Sort options and table names come from allow-lists. The setup script escapes account values.
* Passwords are hashed with bcrypt. JWTs expire after 8 hours. Failed sign-ins are rate-limited. The role is re-read from the database on each request.
* Credentials live only in `server/.env`, which is git-ignored.
* The API runs as an account limited to `SELECT/INSERT/UPDATE/DELETE` on this database.
* **SQL Playground**, in layers:
  1. Separate MySQL accounts hold `SELECT` only on permitted tables; neither can read `users`. This is the main boundary.
  2. A guard allows one `SELECT`/`WITH` statement and blocks file access, locks, sleeps, variables, executable comments and some memory-heavy functions. It is deliberately strict, so a few harmless queries (for example ones using `CHARACTER SET`) are refused.
  3. Each query gets a new read-only connection, a 3 s limit, a 500-row cap, and shortened long values. Requests are rate-limited, with at most 5 connections per account.

  This suits a class or trusted library. It is not hardened for anonymous public access: a hostile signed-in user could still run expensive queries.

## Tests

```bash
npm test
```
There are 21 unit and integration tests, run against your configured MySQL database after `db:setup`. They use the admin login, create temporary records (including one deliberately corrupted inventory row of their own) and remove them afterwards. Auto-increment IDs advance. Run them on a development database; they also assume the seeded demo accounts and sample data.

## REST API

All routes except `/api/health`, `/api/auth/login` and `POST /api/signups` need `Authorization: Bearer <token>`. **L** = librarian only.

| Method and path | Purpose |
|---|---|
| `GET /api/health` | API and database status |
| `POST /api/auth/login`, `GET /api/auth/me` | Authentication |
| `POST /api/signups` | Public: request a student account (10 per hour per address, 200 pending at most) |
| `GET /api/signups`, `POST /api/signups/:id/approve`, `DELETE /api/signups/:id` | **L** review requests |
| `GET /api/dashboard` | Statistics from one consistent snapshot |
| `GET /api/books`, `/books/lookups`, `/books/:id` | Search and read |
| `POST /api/books`, `PUT`/`DELETE /api/books/:id` | **L** |
| `GET /api/members/me` | Student's own record |
| `GET`/`POST /api/members`, `GET`/`PUT`/`DELETE /api/members/:id` | **L** |
| `PUT /api/members/:id/login` | **L** create or reset a student login |
| `GET /api/loans`, `/loans/options` | **L** |
| `POST /api/loans/issue`, `/loans/:id/return` | **L** transactions |
| `GET /api/schema`, `/schema/tables/:name` | Schema explorer |
| `GET /api/playground/examples`, `POST /api/playground/query` | SQL Playground |

## Structure

```
client/     React (Vite), React Router, Axios, Recharts, React Flow, plain CSS
server/     Express routes, middleware, validation, setup script, tests
database/   schema.sql, seed.sql
```

## Not included

Fines, reservations, email verification, a screen for changing the librarian password, and revoking an existing token after a password reset (it expires on its own). Sign-in lasts for the browser tab.

Sample people and contact details are fictional. Sample ISBNs are made up (with valid check digits), and publisher and year pairings are illustrative, not bibliographic records.

## Troubleshooting

| Message | Fix |
|---|---|
| `Missing environment variable …` | Run `npm run env:init`. |
| `Setup failed: Access denied …` | Check the admin login in `server/.env` (see step 3). |
| `ECONNREFUSED` | Start MySQL; check `DB_HOST` and `DB_PORT`. |
| `Your password does not satisfy the current policy` | Use stronger values in `server/.env`. |
| `already has tables` | Expected on a second setup; use `db:reset` only if you want to erase the data. |
