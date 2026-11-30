// Lending policy per membership type (business rules enforced inside the issue transaction).
module.exports = {
  LOAN_POLICY: {
    STUDENT: { maxLoans: 3, loanDays: 14 },
    FACULTY: { maxLoans: 8, loanDays: 30 },
    PUBLIC: { maxLoans: 2, loanDays: 14 },
    PREMIUM: { maxLoans: 5, loanDays: 21 },
  },
  MAX_LOAN_DAYS: 90,
  MAX_ACTIVE_VIOLATIONS: 3, // at this many active violations, borrowing is blocked
  VIOLATION_REASONS: ['LATE_RETURN', 'DAMAGED_BOOK', 'LOST_BOOK', 'MISCONDUCT', 'OTHER'],
};
