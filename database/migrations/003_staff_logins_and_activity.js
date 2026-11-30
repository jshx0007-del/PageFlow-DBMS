// MySQL has no "ADD COLUMN IF NOT EXISTS", so each change is checked first.
module.exports = async (conn, db) => {
  const exists = async (view, nameColumn, table, name) => {
    const [rows] = await conn.query(
      `SELECT 1 FROM information_schema.${view} WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND ${nameColumn} = ?`,
      [db, table, name]
    );
    return rows.length > 0;
  };
  const column = (t, n) => exists('COLUMNS', 'COLUMN_NAME', t, n);
  const constraint = (t, n) => exists('TABLE_CONSTRAINTS', 'CONSTRAINT_NAME', t, n);

  await conn.query("ALTER TABLE users MODIFY role ENUM('LIBRARIAN','STUDENT','STAFF') NOT NULL");
  if (!(await column('users', 'staff_id'))) await conn.query('ALTER TABLE users ADD COLUMN staff_id INT UNSIGNED NULL AFTER member_id');
  if (!(await constraint('users', 'uq_users_staff'))) await conn.query('ALTER TABLE users ADD CONSTRAINT uq_users_staff UNIQUE (staff_id)');
  if (!(await constraint('users', 'fk_users_staff'))) {
    await conn.query('ALTER TABLE users ADD CONSTRAINT fk_users_staff FOREIGN KEY (staff_id) REFERENCES staff (staff_id) ON DELETE RESTRICT ON UPDATE RESTRICT');
  }
  if (!(await constraint('users', 'chk_users_staff'))) {
    await conn.query("ALTER TABLE users ADD CONSTRAINT chk_users_staff CHECK ((role = 'STAFF') = (staff_id IS NOT NULL))");
  }
  for (const col of ['issued_by', 'returned_by']) {
    if (!(await column('borrow_records', col))) await conn.query(`ALTER TABLE borrow_records ADD COLUMN ${col} INT UNSIGNED NULL`);
    if (!(await constraint('borrow_records', `fk_borrow_${col}`))) {
      await conn.query(`ALTER TABLE borrow_records ADD CONSTRAINT fk_borrow_${col} FOREIGN KEY (${col}) REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE RESTRICT`);
    }
  }
};
