// Member violations: staff and librarians record them; only the librarian clears them.
const router = require('express').Router();
const { query, withTransaction } = require('../db');
const { librarianOnly, staffOrLibrarian } = require('../middleware/auth');
const { HttpError } = require('../utils/http');
const { toId, text } = require('../utils/validate');
const { MAX_ACTIVE_VIOLATIONS, VIOLATION_REASONS } = require('../utils/policy');

router.post('/', staffOrLibrarian, async (req, res) => {
  const memberId = toId(req.body?.member_id, 'member');
  const reason = text(req.body?.reason).toUpperCase();
  const note = text(req.body?.note) || null;
  const borrowId = req.body?.borrow_id ? toId(req.body.borrow_id, 'loan') : null;
  const errors = {};
  if (!VIOLATION_REASONS.includes(reason)) errors.reason = 'Choose a reason.';
  if (note && note.length > 255) errors.note = 'Keep the note under 255 characters.';
  if (!note && (reason === 'MISCONDUCT' || reason === 'OTHER')) errors.note = 'Describe what happened.';
  if (reason === 'LATE_RETURN' && !borrowId) errors.borrow_id = 'Choose the late loan.';
  if (Object.keys(errors).length) throw new HttpError(400, 'Please correct the highlighted fields.', errors);

  const result = await withTransaction(async (conn) => {
    // The member row lock serializes violations and issues for this member.
    const [member] = await query('SELECT full_name FROM members WHERE member_id = ? FOR UPDATE', [memberId], conn);
    if (!member) throw new HttpError(404, 'Member not found.');
    const [{ active }] = await query('SELECT COUNT(*) AS active FROM violations WHERE member_id = ? AND cleared_at IS NULL', [memberId], conn);
    if (active >= MAX_ACTIVE_VIOLATIONS) {
      throw new HttpError(409, `${member.full_name} already has ${MAX_ACTIVE_VIOLATIONS} active violations, the maximum.`);
    }
    if (borrowId) {
      const [loan] = await query(
        'SELECT member_id, DATEDIFF(COALESCE(return_date, CURRENT_DATE), due_date) AS days_late FROM borrow_records WHERE borrow_id = ?',
        [borrowId], conn
      );
      if (!loan || loan.member_id !== memberId) throw new HttpError(400, 'That loan does not belong to this member.', { borrow_id: 'Choose one of this member\'s loans.' });
      if (reason === 'LATE_RETURN' && loan.days_late <= 0) throw new HttpError(409, 'That loan is not late.', { borrow_id: 'This loan is not late.' });
      const [{ same }] = await query(
        'SELECT COUNT(*) AS same FROM violations WHERE borrow_id = ? AND reason = ? AND cleared_at IS NULL', [borrowId, reason], conn
      );
      if (same > 0) throw new HttpError(409, 'This violation is already recorded for that loan.');
    }
    const [insert] = await conn.execute(
      'INSERT INTO violations (member_id, borrow_id, reason, note, recorded_by) VALUES (?, ?, ?, ?, ?)',
      [memberId, borrowId, reason, note, req.user.user_id]
    );
    return { violation_id: insert.insertId, active_violations: active + 1, blocked: active + 1 >= MAX_ACTIVE_VIOLATIONS };
  });
  res.status(201).json(result);
});

router.post('/:id/clear', librarianOnly, async (req, res) => {
  const id = toId(req.params.id, 'violation ID');
  const result = await query(
    'UPDATE violations SET cleared_at = CURRENT_TIMESTAMP, cleared_by = ? WHERE violation_id = ? AND cleared_at IS NULL',
    [req.user.user_id, id]
  );
  if (result.affectedRows !== 1) throw new HttpError(409, 'This violation does not exist or was already cleared.');
  res.json({ message: 'Violation cleared.' });
});

module.exports = router;
