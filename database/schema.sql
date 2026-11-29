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
  PRIMARY KEY (borrow_id),
  KEY idx_borrow_status_due (status, due_date),
  KEY idx_borrow_issue_date (issue_date),
  CONSTRAINT fk_borrow_book   FOREIGN KEY (book_id)   REFERENCES books (book_id)     ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_borrow_member FOREIGN KEY (member_id) REFERENCES members (member_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT chk_borrow_due    CHECK (due_date >= issue_date),
  CONSTRAINT chk_borrow_return CHECK (return_date IS NULL OR return_date >= issue_date),
  CONSTRAINT chk_borrow_state  CHECK ((status = 'RETURNED' AND return_date IS NOT NULL) OR (status = 'ISSUED' AND return_date IS NULL))
) ENGINE=InnoDB;

-- Application logins (needed for authentication and role-based access).
-- A student login is linked to exactly one member; librarians and staff have no member link.
CREATE TABLE users (
  user_id        INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username       VARCHAR(190) NOT NULL,
  password_hash  VARCHAR(100) NOT NULL,
  role           ENUM('LIBRARIAN','STAFF','STUDENT') NOT NULL,
  member_id      INT UNSIGNED NULL,
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  CONSTRAINT uq_users_username UNIQUE (username),
  CONSTRAINT uq_users_member UNIQUE (member_id),
  CONSTRAINT fk_users_member FOREIGN KEY (member_id) REFERENCES members (member_id) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB;

-- Pending sign-ups. A row is deleted once a librarian or staff member approves or rejects it.
-- No foreign keys: the member and login do not exist until approval.
CREATE TABLE signup_requests (
  request_id     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name      VARCHAR(150) NOT NULL,
  email          VARCHAR(190) NOT NULL,
  phone          VARCHAR(20)  NOT NULL,
  password_hash  VARCHAR(100) NOT NULL,
  requested_role ENUM('STUDENT','STAFF') NOT NULL DEFAULT 'STUDENT',
  requested_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (request_id),
  CONSTRAINT uq_signup_email UNIQUE (email),
  CONSTRAINT chk_signup_name  CHECK (CHAR_LENGTH(TRIM(full_name)) > 0),
  CONSTRAINT chk_signup_email CHECK (email LIKE '%_@_%._%')
) ENGINE=InnoDB;
