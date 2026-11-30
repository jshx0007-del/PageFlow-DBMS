# PageFlow — Library Management System

PageFlow is a full-stack library management system with a normalized MySQL database. The librarian manages the whole library, including staff and member accounts. Staff maintain the book inventory and handle loans. Students browse the catalogue and track their borrowing. Everyone can explore the database schema and run read-only SQL queries.

**Live demo:** <https://pageflow-dbms.onrender.com>

## Features

| Section | What it does |
|---|---|
| Dashboard | Live SQL statistics, 12-month borrowing trends, popular books, category stock and recent transactions |
| Book Management | Add, view, edit and delete books; search by title, author, ISBN or category |
| Member Management | Member records, search, membership types, borrowing histories and student logins |
| Sign-up Approval | Students request an account; a librarian approves or rejects it |
| Staff Management | The librarian adds staff, edits their details, resets passwords and deactivates accounts |
| Issue & Return | Transactional issue and return, due dates, overdue detection, full history and who handled each loan |
| Violations | Staff record member violations; three active violations block borrowing |
| Database Explorer | Interactive ER diagram with table structure, sample records, constraints and SQL definitions |
| SQL Playground | Safe `SELECT` queries with JOIN, GROUP BY, ORDER BY, aggregate and subquery examples |

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React, React Router, Axios, CSS3, Vite |
| Charts and ER diagram | Recharts, React Flow |
| Backend | Node.js, Express (REST API) |
| Database | MySQL, MySQL2 |
| Authentication | JWT, bcrypt |

## Project structure

```
client/     React frontend
server/     Express API, setup scripts and tests
database/   SQL schema and seed data
```

## Getting started

### Requirements

* **Node.js** 20.19+ or 22.12+
* **MySQL** 8.0.16 or later. MariaDB (included in XAMPP) is not supported.

On Windows, use a Command Prompt terminal.

### Installation

Run these from the project folder.

**1. Install dependencies**
```bash
npm run install:all
```

**2. Create the settings file**
```bash
npm run env:init
```
This creates `server/.env` with random passwords and a JWT secret.

**3. Add your MySQL admin login** to `server/.env`. Use double quotes if the password contains `#` or spaces.
```
DB_ADMIN_USER=root
DB_ADMIN_PASSWORD="your-mysql-password"
```
To choose your own sign-in passwords, also edit `SEED_LIBRARIAN_PASSWORD` and `SEED_STUDENT_PASSWORD` now.

On Ubuntu or Debian, `root` usually cannot sign in with a password. Run `sudo mysql`, create an admin account, and use it above:
```sql
CREATE USER 'pf_admin'@'localhost' IDENTIFIED BY 'Choose-A-Strong-Password1!';
GRANT ALL PRIVILEGES ON *.* TO 'pf_admin'@'localhost' WITH GRANT OPTION;
```

**4. Create the database**
```bash
npm run db:setup
```
This creates the tables, loads sample data, and sets up the database accounts and demo sign-ins. It will not overwrite existing tables. `npm run db:reset` **deletes the database** and rebuilds it.

**5. Start the app**
```bash
npm run dev
```
Open <http://localhost:5173>. The API runs on port 5000. If that port is taken, set `PORT=5001` in `server/.env`, then copy `client/.env.example` to `client/.env` and set `API_PROXY_TARGET=http://localhost:5001`.

For a single-server production build, run `npm run build` and then `npm start`.

### Signing in

| Role | Username | Password (in your settings file) |
|---|---|---|
| Librarian | `librarian` | `SEED_LIBRARIAN_PASSWORD` |
| Student | `aarav.sharma@example.edu` | `SEED_STUDENT_PASSWORD` |

**Staff** sign in with their email and the password the librarian sets under **Staff**. A new database has no staff accounts, and staff cannot sign themselves up.

New students can choose **Create an account** on the sign-in page. A librarian must approve the request under **Sign-up Requests**. Email addresses are not verified, so the librarian should confirm each student's identity. Requests for an already registered email show the same message but create nothing.

## Roles and permissions

| Capability | Librarian | Staff | Student |
|---|:--:|:--:|:--:|
| Dashboard totals and charts | ✓ | ✓ | ✓ |
| Recent transactions | All | All | Own only |
| Browse books | ✓ | ✓ | ✓ |
| Add and edit books and copy counts | ✓ | ✓ | – |
| Delete books | ✓ | – | – |
| Issue and return | ✓ | ✓ | – |
| View members and their histories | ✓ | ✓ | Own record only |
| Add, edit and delete members | ✓ | – | – |
| Approve sign-ups, create student logins, reset their passwords | ✓ | – | – |
| Manage staff accounts | ✓ | – | – |
| Record violations | ✓ | ✓ | – |
| Clear violations | ✓ | – | – |
| ER diagram and table structure | ✓ | ✓ | ✓ |
| Sample records | All tables (password hashes hidden) | Same tables as their playground | Catalogue tables only |
| SQL Playground | Catalogue, `members`, `borrow_records`, `violations`, `staff` | Catalogue, `members`, `borrow_records`, `violations` | Catalogue only |

The catalogue tables are `authors`, `publishers`, `categories` and `books`.

## Violations

* Reasons are late return, damaged book, lost book, misconduct and other. Misconduct and other need a note.
* A late return must be linked to one of the member's late loans. A loan can have only one active violation for each reason.
* A member can have at most **3 active violations**. At three, they cannot borrow, but can still sign in and return books.
* Only the librarian can clear a violation. Cleared violations stay in the history.
* Members can see their own violations and notes under **My Library**.
* Violations are recorded manually; a late return does not create one automatically. Recording a lost or damaged book does not change copy counts, so update the book as well.

## Staff accounts

Staff accounts are deactivated rather than deleted, so the record of who issued books, processed returns and recorded violations is kept. A deactivated account loses access immediately and can be reactivated. Loans with no recorded handler, including the sample history, show **Not recorded**.

## Database design

The schema is in [`database/schema.sql`](database/schema.sql), and the sample data is in [`database/seed.sql`](database/seed.sql). **PK** is a primary key and **FK** is a foreign key.

| Table | Columns |
|---|---|
| `authors` | `author_id` PK, `author_name` |
| `publishers` | `publisher_id` PK, `publisher_name` |
| `categories` | `category_id` PK, `category_name` |
| `books` | `book_id` PK, `isbn` unique, `title`, `author_id` FK, `publisher_id` FK, `category_id` FK, `publication_year`, `total_copies`, `available_copies` |
| `members` | `member_id` PK, `full_name`, `email` unique, `phone`, `registration_date`, `membership_type` |
| `borrow_records` | `borrow_id` PK, `book_id` FK, `member_id` FK, `issue_date`, `due_date`, `return_date`, `status`, `issued_by` FK (optional), `returned_by` FK (optional) |
| `staff` | `staff_id` PK, `full_name`, `email` unique, `phone`, `joined_date`, `is_active` |
| `users` | `user_id` PK, `username` unique, `password_hash`, `role`, `member_id` unique FK (optional), `staff_id` unique FK (optional), `created_at` |
| `violations` | `violation_id` PK, `member_id` FK, `borrow_id` FK (optional), `reason`, `note`, `recorded_by` FK, `recorded_at`, `cleared_by` FK (optional), `cleared_at` |
| `signup_requests` | `request_id` PK, `full_name`, `email` unique, `phone`, `password_hash`, `requested_at` |

### Relationships

| Parent → child | Cardinality | On delete |
|---|---|---|
| authors → books | 1 : 0..N | RESTRICT |
| publishers → books | 1 : 0..N | RESTRICT |
| categories → books | 1 : 0..N | RESTRICT |
| books → borrow_records | 1 : 0..N | RESTRICT |
| members → borrow_records | 1 : 0..N | RESTRICT |
| members → users | 0..1 : 0..1 | CASCADE |
| staff → users | 0..1 : 0..1 | RESTRICT |
| users → borrow_records (`issued_by`) | 0..1 : 0..N | RESTRICT |
| users → borrow_records (`returned_by`) | 0..1 : 0..N | RESTRICT |
| members → violations | 1 : 0..N | RESTRICT |
| borrow_records → violations | 0..1 : 0..N | RESTRICT |
| users → violations (`recorded_by`) | 1 : 0..N | RESTRICT |
| users → violations (`cleared_by`) | 0..1 : 0..N | RESTRICT |

`borrow_records` links members and books in a many-to-many relationship over time. `signup_requests` has no foreign keys, because the member is created only on approval. The Database Explorer builds its ER diagram from `INFORMATION_SCHEMA`, so it reflects the actual database.

### Design notes

* **Normalization:** the design follows Third Normal Form, with one deliberate exception: `available_copies` could be calculated from open loans. It is stored for direct access, updated inside transactions, and constrained to between 0 and `total_copies`.
* **One author per book:** supporting co-authors would need a `book_authors` junction table.
* **Overdue status** is calculated (`status = 'ISSUED' AND due_date < CURRENT_DATE`). The stored status is `ISSUED` or `RETURNED`.
* **Integrity:** foreign keys, unique keys and CHECK constraints cover ISBN format, publication year, copy counts, loan dates, loan status, staff logins and cleared violations. The three-violation limit is enforced by the application inside a locked transaction. The application also validates ISBN check digits.
* **History:** books and members with loan records, and members with violation records, cannot be deleted. To withdraw a book, reduce its total copies to the number on loan, or 0.

### Transactions

**Issue:** lock the member and book rows (`SELECT … FOR UPDATE`) → check availability, violations and lending rules → reduce available copies → insert the loan → commit.

**Violation:** lock the member → count active violations → insert if there are fewer than three → commit. The lock prevents simultaneous requests from passing the limit.

**Return:** lock the loan → check that it is still open → mark it returned → increase available copies → commit.

If any step fails, the whole transaction is rolled back. Deadlocks and lock timeouts are retried.

### Lending rules

| Membership | Maximum loans | Default period |
|---|--:|--:|
| Student | 3 | 14 days |
| Faculty | 8 | 30 days |
| Public | 2 | 14 days |
| Premium | 5 | 21 days |

Members with an overdue book or three active violations cannot borrow, and no member can hold two copies of the same book. Due dates can be 1 to 90 days ahead. These rules are set in `server/src/utils/policy.js` and `server/src/routes/loans.js`.

### Sample data

A new database contains 31 books (104 copies), 27 authors, 17 publishers, 8 categories, 22 members, 210 loan records and 2 user accounts. Loan dates are relative to the setup date. People and contact details are fictional, ISBNs are made up, and publisher and year details are illustrative.

## Security

* Application queries pass values through prepared statements. Sort options and table names come from allow-lists.
* Passwords are hashed with bcrypt. Sessions use JWTs that expire after 8 hours by default.
* Failed sign-ins and sign-up requests are rate-limited. Permissions are checked by the API on every protected request.
* The application's database account is limited to `SELECT`, `INSERT`, `UPDATE` and `DELETE`.
* The SQL Playground uses separate MySQL accounts with `SELECT` access to permitted tables only. It accepts a single query, blocks risky features, and applies a 3-second time limit and a 500-row cap.
* Secrets are kept in environment variables and excluded from Git.

The SQL Playground is intended for a class or trusted library. It is not hardened for untrusted public use.

## Deployment (Render and Aiven)

A single Render Web Service runs the frontend and backend, because Express serves the built React app. MySQL is hosted on Aiven.

### 1. Database

1. Create a MySQL service on Aiven and download its CA certificate as `server/ca.pem`.
2. Copy `server/.env` to `server/.env.cloud`, then set these values (add any that are missing):
   ```
   DB_HOST=<aiven-host>
   DB_PORT=<aiven-port>
   DB_NAME=pageflow
   DB_ADMIN_USER=avnadmin
   DB_ADMIN_PASSWORD="<aiven-password>"
   DB_USER_HOST=%
   DB_SSL=true
   DB_SSL_CA_FILE=ca.pem
   ```
   Use sign-in passwords, database account passwords and a `JWT_SECRET` that differ from your local ones.
3. From the `server` folder, create the online database:
   ```bash
   node scripts/setup-db.js --env=.env.cloud
   ```
   Always include `--env=.env.cloud`. Without it, the script uses your local settings. For the online app, sign in with the passwords in `.env.cloud`.

### 2. Web service

Push the project to GitHub, create a Render **Web Service** from the repository, and use these settings:

| Setting | Value |
|---|---|
| Root Directory | Leave blank |
| Build Command | `npm install --prefix server && npm install --include=dev --prefix client && npm run build` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |

Add these environment variables:
```
NODE_VERSION=22
TRUST_PROXY=1
DB_SSL=true
DB_SSL_CA_FILE=/etc/secrets/ca.pem
```
Copy these from `.env.cloud`, without surrounding quotes: `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET`, `DB_PLAYGROUND_LIBRARIAN_USER`, `DB_PLAYGROUND_LIBRARIAN_PASSWORD`, `DB_PLAYGROUND_STAFF_USER`, `DB_PLAYGROUND_STAFF_PASSWORD`, `DB_PLAYGROUND_STUDENT_USER` and `DB_PLAYGROUND_STUDENT_PASSWORD`.

Add a **Secret File** named `ca.pem` containing the full certificate. Do not add `DB_ADMIN_*`, `SEED_*` or `NODE_ENV=production`.

To check the deployment, open `/api/health` on your app's address. It should return `{"status":"ok","database":"connected"}`. A free Render service sleeps when idle, so the first visit may be slow.

## Environment files

| File | Purpose |
|---|---|
| `server/.env` | Local settings |
| `server/.env.cloud` | Settings for managing the online database |
| `server/ca.pem` | Online database certificate |

Never commit or share these files. `server/.env.example` lists the available settings.

## Changing the librarian password

Editing the settings file alone does not change an existing password. Set the new `SEED_LIBRARIAN_PASSWORD` (8 to 72 characters; fewer if using non-English characters) in `server/.env`. Then run this as one line from the `server` folder in Command Prompt:

```bat
node -e "const {pool,query}=require('./src/db');const bcrypt=require('bcryptjs');(async()=>{const p=process.env.SEED_LIBRARIAN_PASSWORD;if(!p||p.length<8||Buffer.byteLength(p)>72)throw new Error('Password must be 8 to 72 characters');const r=await query('UPDATE users SET password_hash=? WHERE username=?',[await bcrypt.hash(p,12),'librarian']);console.log(r.affectedRows===1?'Librarian password changed':'No librarian account found')})().catch(e=>console.log(e.message)).finally(()=>pool.end())"
```
For the online database, edit `.env.cloud` and add ` -- --env=.env.cloud` to the end of the command. This assumes the username is `librarian`.

## Testing

```bash
npm test
```
The project includes 28 unit and integration tests, covering authentication, roles, CRUD, transactions, concurrent requests, violations, staff accounts, constraints, the schema explorer, SQL Playground safety and sign-up approval. Run them only on a local development database with the sample data. They use the MySQL admin account and create temporary records that are removed afterwards.

## REST API

Except for `/api/health`, `/api/auth/login` and `POST /api/signups`, routes require `Authorization: Bearer <token>`. **L** means librarian only, and **S** means staff or librarian.

| Method and path | Purpose |
|---|---|
| `GET /api/health` | API and database status |
| `POST /api/auth/login`, `GET /api/auth/me` | Authentication |
| `POST /api/signups` | Request a student account |
| `GET /api/signups`, `POST /api/signups/:id/approve`, `DELETE /api/signups/:id` | **L** review requests |
| `GET /api/dashboard` | Dashboard statistics |
| `GET /api/books`, `/api/books/lookups`, `/api/books/:id` | Search and view books |
| `POST /api/books`, `PUT /api/books/:id` | **S** add and edit books |
| `DELETE /api/books/:id` | **L** delete books |
| `GET /api/members/me` | Student's own record |
| `GET /api/members`, `GET /api/members/:id` | **S** view members |
| `POST /api/members`, `PUT` and `DELETE /api/members/:id` | **L** manage members |
| `PUT /api/members/:id/login` | **L** create or reset a student login |
| `GET /api/loans`, `/api/loans/options` | **S** view loans |
| `POST /api/loans/issue`, `/api/loans/:id/return` | **S** issue and return |
| `POST /api/violations` | **S** record a violation |
| `POST /api/violations/:id/clear` | **L** clear a violation |
| `GET` and `POST /api/staff`, `PUT /api/staff/:id` | **L** manage staff |
| `PUT /api/staff/:id/password`, `PUT /api/staff/:id/status` | **L** reset password; activate or deactivate |
| `GET /api/schema`, `/api/schema/tables/:name` | Database Explorer |
| `GET /api/playground/examples`, `POST /api/playground/query` | SQL Playground |

## Troubleshooting

| Problem | Fix |
|---|---|
| `Missing environment variable` | Check that `server/.env` exists and contains the named setting. For a first installation, run `npm run env:init`. |
| `Access denied` | Check that the credentials in your settings file match the MySQL accounts. |
| `already has tables` | Setup has already run, so start the app. |
| `ECONNREFUSED` | Start MySQL and check `DB_HOST` and `DB_PORT`. |
| `vite: not found` during deployment | Use the Render build command above. |
| Certificate or `ca.pem` error on Render | Check the Secret File and set `DB_SSL_CA_FILE=/etc/secrets/ca.pem`. |

## Limitations

* No fines, reservations or email verification.
* No in-app screen for changing your own password.
* Resetting a password does not end existing sessions; they expire on their own.
* Sign-in lasts only for the current browser tab.
* Dates follow the database server's time zone. On a UTC server, dates in India are one day behind between midnight and 5:30 AM, which affects due and overdue dates.
