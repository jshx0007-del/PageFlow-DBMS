-- PageFlow schema (MySQL 8.0.16+, required so that CHECK constraints are enforced).
-- Run against an EMPTY database. `npm run db:setup` does this for you.

CREATE TABLE authors (
  author_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  author_name  VARCHAR(150) NOT NULL,
  PRIMARY KEY (author_id),
  CONSTRAINT uq_authors_name UNIQUE (author_name),
  CONSTRAINT chk_authors_name CHECK (CHAR_LENGTH(TRIM(author_name)) > 0)
) ENGINE=InnoDB;

CREATE TABLE publishers (
  publisher_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  publisher_name  VARCHAR(150) NOT NULL,
  PRIMARY KEY (publisher_id),
  CONSTRAINT uq_publishers_name UNIQUE (publisher_name),
  CONSTRAINT chk_publishers_name CHECK (CHAR_LENGTH(TRIM(publisher_name)) > 0)
) ENGINE=InnoDB;

CREATE TABLE categories (
  category_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  category_name  VARCHAR(100) NOT NULL,
  PRIMARY KEY (category_id),
  CONSTRAINT uq_categories_name UNIQUE (category_name),
  CONSTRAINT chk_categories_name CHECK (CHAR_LENGTH(TRIM(category_name)) > 0)
) ENGINE=InnoDB;

CREATE TABLE books (
  book_id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  isbn              VARCHAR(13)  NOT NULL,
  title             VARCHAR(255) NOT NULL,
  author_id         INT UNSIGNED NOT NULL,
  publisher_id      INT UNSIGNED NOT NULL,
  category_id       INT UNSIGNED NOT NULL,
  publication_year  SMALLINT UNSIGNED NOT NULL,
  total_copies      INT NOT NULL DEFAULT 1,
  available_copies  INT NOT NULL DEFAULT 1,
  PRIMARY KEY (book_id),
  CONSTRAINT uq_books_isbn UNIQUE (isbn),
  KEY idx_books_title (title),
  CONSTRAINT fk_books_author    FOREIGN KEY (author_id)    REFERENCES authors (author_id)       ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_books_publisher FOREIGN KEY (publisher_id) REFERENCES publishers (publisher_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_books_category  FOREIGN KEY (category_id)  REFERENCES categories (category_id)  ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_books_isbn      CHECK (REGEXP_LIKE(isbn, '^([0-9]{9}[0-9X]|[0-9]{13})$')),
  CONSTRAINT chk_books_year      CHECK (publication_year BETWEEN 1450 AND 2100),
  CONSTRAINT chk_books_total     CHECK (total_copies >= 0),
  CONSTRAINT chk_books_available CHECK (available_copies >= 0 AND available_copies <= total_copies)
) ENGINE=InnoDB;

CREATE TABLE members (
  member_id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name          VARCHAR(150) NOT NULL,
  email              VARCHAR(190) NOT NULL,
  phone              VARCHAR(20)  NOT NULL,
  registration_date  DATE NOT NULL DEFAULT (CURRENT_DATE),
  membership_type    ENUM('STUDENT','FACULTY','PUBLIC','PREMIUM') NOT NULL DEFAULT 'STUDENT',
  PRIMARY KEY (member_id),
  CONSTRAINT uq_members_email UNIQUE (email),
  CONSTRAINT chk_members_name  CHECK (CHAR_LENGTH(TRIM(full_name)) > 0),
  CONSTRAINT chk_members_email CHECK (email LIKE '%_@_%._%')
) ENGINE=InnoDB;

-- Library staff. Staff are deactivated rather than deleted, so activity history stays complete.
CREATE TABLE staff (
  staff_id     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name    VARCHAR(150) NOT NULL,
  email        VARCHAR(190) NOT NULL,
  phone        VARCHAR(20)  NOT NULL,
  joined_date  DATE NOT NULL DEFAULT (CURRENT_DATE),
  is_active    TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (staff_id),
  CONSTRAINT uq_staff_email UNIQUE (email),
  CONSTRAINT chk_staff_name   CHECK (CHAR_LENGTH(TRIM(full_name)) > 0),
  CONSTRAINT chk_staff_email  CHECK (email LIKE '%_@_%._%'),
  CONSTRAINT chk_staff_active CHECK (is_active IN (0, 1))
) ENGINE=InnoDB;

-- Application logins (needed for authentication and role-based access).
-- A student login is linked to a member, a staff login to a staff record; a librarian to neither.
CREATE TABLE users (
  user_id        INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username       VARCHAR(190) NOT NULL,
  password_hash  VARCHAR(100) NOT NULL,
  role           ENUM('LIBRARIAN','STUDENT','STAFF') NOT NULL,
  member_id      INT UNSIGNED NULL,
  staff_id       INT UNSIGNED NULL,
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  CONSTRAINT uq_users_username UNIQUE (username),
  CONSTRAINT uq_users_member UNIQUE (member_id),
  CONSTRAINT uq_users_staff UNIQUE (staff_id),
  CONSTRAINT fk_users_staff FOREIGN KEY (staff_id) REFERENCES staff (staff_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT chk_users_staff CHECK ((role = 'STAFF') = (staff_id IS NOT NULL)),
  CONSTRAINT fk_users_member FOREIGN KEY (member_id) REFERENCES members (member_id) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB;

-- "Overdue" is intentionally NOT a stored status: it depends on today's date and
-- would go stale. It is derived: status = 'ISSUED' AND due_date < CURRENT_DATE.
CREATE TABLE borrow_records (
  borrow_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  book_id      INT UNSIGNED NOT NULL,
  member_id    INT UNSIGNED NOT NULL,
  issue_date   DATE NOT NULL DEFAULT (CURRENT_DATE),
  due_date     DATE NOT NULL,
  return_date  DATE NULL,
  status       ENUM('ISSUED','RETURNED') NOT NULL DEFAULT 'ISSUED',
  issued_by    INT UNSIGNED NULL,   -- login that issued the book (NULL = not recorded)
  returned_by  INT UNSIGNED NULL,   -- login that processed the return
  PRIMARY KEY (borrow_id),
  KEY idx_borrow_status_due (status, due_date),
  KEY idx_borrow_issue_date (issue_date),
  CONSTRAINT fk_borrow_book   FOREIGN KEY (book_id)   REFERENCES books (book_id)     ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_borrow_member FOREIGN KEY (member_id) REFERENCES members (member_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_borrow_issued_by   FOREIGN KEY (issued_by)   REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_borrow_returned_by FOREIGN KEY (returned_by) REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT chk_borrow_due    CHECK (due_date >= issue_date),
  CONSTRAINT chk_borrow_return CHECK (return_date IS NULL OR return_date >= issue_date),
  CONSTRAINT chk_borrow_state  CHECK ((status = 'RETURNED' AND return_date IS NOT NULL) OR (status = 'ISSUED' AND return_date IS NULL))
) ENGINE=InnoDB;

-- Violations recorded against members. They are cleared, never deleted.
-- A violation is active while cleared_at IS NULL. At 3 active violations borrowing is blocked.
CREATE TABLE violations (
  violation_id  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  member_id     INT UNSIGNED NOT NULL,
  borrow_id     INT UNSIGNED NULL,
  reason        ENUM('LATE_RETURN','DAMAGED_BOOK','LOST_BOOK','MISCONDUCT','OTHER') NOT NULL,
  note          VARCHAR(255) NULL,
  recorded_by   INT UNSIGNED NOT NULL,
  recorded_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cleared_by    INT UNSIGNED NULL,
  cleared_at    TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (violation_id),
  KEY idx_violations_member (member_id, cleared_at),
  CONSTRAINT fk_violations_member      FOREIGN KEY (member_id)   REFERENCES members (member_id)        ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_violations_borrow      FOREIGN KEY (borrow_id)   REFERENCES borrow_records (borrow_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_violations_recorded_by FOREIGN KEY (recorded_by) REFERENCES users (user_id)            ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_violations_cleared_by  FOREIGN KEY (cleared_by)  REFERENCES users (user_id)            ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT chk_violations_cleared CHECK ((cleared_at IS NULL) = (cleared_by IS NULL))
) ENGINE=InnoDB;

-- Pending student sign-ups. A row is deleted once a librarian approves or rejects it.
-- No foreign keys: the member and login do not exist until approval.
CREATE TABLE signup_requests (
  request_id     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name      VARCHAR(150) NOT NULL,
  email          VARCHAR(190) NOT NULL,
  phone          VARCHAR(20)  NOT NULL,
  password_hash  VARCHAR(100) NOT NULL,
  requested_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (request_id),
  CONSTRAINT uq_signup_email UNIQUE (email),
  CONSTRAINT chk_signup_name  CHECK (CHAR_LENGTH(TRIM(full_name)) > 0),
  CONSTRAINT chk_signup_email CHECK (email LIKE '%_@_%._%')
) ENGINE=InnoDB;
