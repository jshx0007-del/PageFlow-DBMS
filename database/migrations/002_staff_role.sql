-- Adds the STAFF role to users.role and requested_role to signup_requests.
-- Safe to run more than once; it does not change or delete existing data.
ALTER TABLE users
  MODIFY COLUMN role ENUM('LIBRARIAN', 'STAFF', 'STUDENT') NOT NULL;

-- Add requested_role column if it does not exist (idempotent via IGNORE).
-- If it already exists, this is a no-op error that we suppress.
SET @col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'signup_requests' AND COLUMN_NAME = 'requested_role');
SET @ddl = IF(@col_exists = 0,
  "ALTER TABLE signup_requests ADD COLUMN requested_role ENUM('STUDENT','STAFF') NOT NULL DEFAULT 'STUDENT' AFTER password_hash",
  'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
