import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errorMessage } from '../api';
import { useApi } from '../hooks';
import { useAuth } from '../auth';
import Violations from '../components/Violations';
import { useFeedback } from '../components/Feedback';
import MemberForm from '../components/MemberForm';
import Modal from '../components/Modal';
import { ErrorBox, Field, PageHeader, Spinner, StatusBadge } from '../components/ui';
import { formatDate, titleCase } from '../format';

function LoginForm({ member, onClose, onSaved }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const { toast } = useFeedback();
  const submit = async (e) => {
    e.preventDefault();
    if (password.length < 8) return setError('At least 8 characters.');
    try {
      await api.put(`/members/${member.member_id}/login`, { password });
      toast('Student login saved.');
      onSaved();
    } catch (err) { setError(errorMessage(err)); }
    return undefined;
  };
  return (
    <Modal title={member.has_login ? 'Reset student password' : 'Create student login'} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <p className="muted">Username: {member.email}</p>
        <Field label="New password" error={error}><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" autoFocus /></Field>
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}

/** Librarian and staff view of a member, or (own) a student's "My Library" page. Only the librarian edits. */
export default function MemberDetail({ own = false }) {
  const { id } = useParams();
  const { data: m, error, reload } = useApi(own ? '/members/me' : `/members/${id}`);
  const [modal, setModal] = useState(null);
  const { isLibrarian } = useAuth();

  if (!m) return error ? <><ErrorBox message={error} onRetry={reload} />{!own && <Link to="/members">← Back to members</Link>}</> : <Spinner />;

  return (
    <>
      <PageHeader title={own ? 'My Library' : m.full_name} subtitle={own ? `Welcome, ${m.full_name}` : <Link to="/members">← All members</Link>}>
        {isLibrarian && <button className="btn ghost" onClick={() => setModal('edit')}>Edit details</button>}
        {isLibrarian && m.membership_type === 'STUDENT' && <button className="btn ghost" onClick={() => setModal('login')}>{m.has_login ? 'Reset password' : 'Create login'}</button>}
      </PageHeader>
      <div className="grid halves">
        <section className="card">
          <h2>Registration details</h2>
          <dl className="details">
            <dt>Member ID</dt><dd>{m.member_id}</dd>
            <dt>Email</dt><dd>{m.email}</dd>
            <dt>Phone</dt><dd>{m.phone}</dd>
            <dt>Registered</dt><dd>{formatDate(m.registration_date)}</dd>
            <dt>Membership</dt><dd><span className="badge">{titleCase(m.membership_type)}</span></dd>
          </dl>
        </section>
        <section className="card">
          <h2>Borrowing summary</h2>
          <dl className="details">
            <dt>Active loans</dt><dd>{m.active_loans} of {m.policy.maxLoans} allowed</dd>
            <dt>Overdue</dt><dd>{m.overdue_loans ? <span className="badge bad">{m.overdue_loans}</span> : 'None'}</dd>
            <dt>Total loans</dt><dd>{m.total_loans}</dd>
            <dt>Standard loan</dt><dd>{m.policy.loanDays} days</dd>
          </dl>
        </section>
      </div>
      {m.active_violations >= m.max_violations && (
        <div className="alert error">{own ? 'You have' : 'This member has'} {m.active_violations} active violations. Borrowing is blocked until the librarian clears one.</div>
      )}
      <Violations member={m} own={own} onChanged={reload} />
      <section className="card">
        <h2>Borrowing history</h2>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Loan</th><th>Book</th><th>Issued</th><th>Due</th><th>Returned</th><th>Status</th></tr></thead>
            <tbody>
              {m.history.map((h) => (
                <tr key={h.borrow_id}>
                  <td className="muted">#{h.borrow_id}</td>
                  <td className="primary-cell"><strong>{h.title}</strong><small>{h.isbn}</small></td>
                  <td>{formatDate(h.issue_date)}</td>
                  <td>{formatDate(h.due_date)}</td>
                  <td>{formatDate(h.return_date)}</td>
                  <td><StatusBadge status={h.display_status} />{h.days_late > 0 && <small className="late">{h.days_late} day{h.days_late > 1 ? 's' : ''} late</small>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {m.history.length === 0 && <p className="empty">No borrowing history yet.</p>}
        </div>
      </section>
      {modal === 'edit' && <MemberForm member={m} onClose={() => setModal(null)} onSaved={() => { setModal(null); reload(); }} />}
      {modal === 'login' && <LoginForm member={m} onClose={() => setModal(null)} onSaved={() => { setModal(null); reload(); }} />}
    </>
  );
}
