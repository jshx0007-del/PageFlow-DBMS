-- Violations recorded against members. They are cleared, never deleted.
-- A violation is active while cleared_at IS NULL. At 3 active violations borrowing is blocked.
CREATE TABLE IF NOT EXISTS violations (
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

