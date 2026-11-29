-- Adds sign-up requests to an existing PageFlow database.
-- Safe to run more than once; it does not change or delete existing data.
CREATE TABLE IF NOT EXISTS signup_requests (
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
