-- Library staff table.
-- Library staff. Staff are deactivated rather than deleted, so activity history stays complete.
CREATE TABLE IF NOT EXISTS staff (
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

