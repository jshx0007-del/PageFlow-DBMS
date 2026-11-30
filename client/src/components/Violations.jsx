import { useState } from 'react';
import api, { errorMessage } from '../api';
import { useAuth } from '../auth';
import { useFeedback } from './Feedback';
import Modal from './Modal';
import { ErrorBox, Field } from './ui';
import { formatDate } from '../format';

const REASONS = {
  LATE_RETURN: 'Late return', DAMAGED_BOOK: 'Damaged book', LOST_BOOK: 'Lost book', MISCONDUCT: 'Misconduct', OTHER: 'Other',
};

function ViolationForm({ member, onClose, onSaved }) {
  const [form, setForm] = useState({ reason: '', borrow_id: '', note: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const { toast, confirm } = useFeedback();
  const late = form.reason === 'LATE_RETURN';
  const noteRequired = form.reason === 'MISCONDUCT' || form.reason === 'OTHER';
  const loans = late ? member.history.filter((h) => h.days_late > 0) : member.history;
  const isLast = member.active_violations + 1 >= member.max_violations;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value, ...(k === 'reason' ? { borrow_id: '' } : {}) });

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (!form.reason) found.reason = 'Choose a reason.';
    if (late && !form.borrow_id) found.borrow_id = loans.length ? 'Choose the late loan.' : 'This member has no late loans.';
    if (noteRequired && !form.note.trim()) found.note = 'Describe what happened.';
    setErrors(found);
    setMessage('');
    if (Object.keys(found).length) return;
    const ok = await confirm({
      title: 'Record this violation?',
      message: `This will be violation ${member.active_violations + 1} of ${member.max_violations} for ${member.full_name}.${isLast ? ' They will not be able to borrow until the librarian clears one.' : ''}`,
      confirmLabel: 'Record violation', danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.post('/violations', { member_id: member.member_id, reason: form.reason, borrow_id: form.borrow_id || null, note: form.note });
      toast('Violation recorded.');
      onSaved();
    } catch (err) {
      setErrors(err.response?.data?.fields || {});
      setMessage(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title="Record a violation" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        {message && <ErrorBox message={message} />}
        <Field label="Reason" error={errors.reason}>
          <select value={form.reason} onChange={set('reason')} autoFocus>
            <option value="">Select a reason…</option>
            {Object.entries(REASONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
        <Field label={late ? 'Late loan' : 'Related loan (optional)'} error={errors.borrow_id}>
          <select value={form.borrow_id} onChange={set('borrow_id')}>
            <option value="">{late && !loans.length ? 'No late loans' : 'None selected'}</option>
            {loans.map((h) => <option key={h.borrow_id} value={h.borrow_id}>#{h.borrow_id} {h.title}{h.days_late > 0 ? ` (${h.days_late} days late)` : ''}</option>)}
          </select>
        </Field>
        <Field label={noteRequired ? 'Note' : 'Note (optional)'} error={errors.note} hint="The member can see this note.">
          <textarea rows={3} maxLength={255} value={form.note} onChange={set('note')} />
        </Field>
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Record violation'}</button>
        </div>
      </form>
    </Modal>
  );
}

/** A member's violations. Staff and librarian record them; only the librarian clears them. */
export default function Violations({ member, own, onChanged }) {
  const { isLibrarian } = useAuth();
  const { toast, confirm } = useFeedback();
  const [adding, setAdding] = useState(false);
  const full = member.active_violations >= member.max_violations;

  const clear = async (v) => {
    if (!(await confirm({ title: 'Clear violation?', message: `"${REASONS[v.reason]}" will stop counting against ${member.full_name}. It stays in the history.`, confirmLabel: 'Clear violation' }))) return;
    try {
      await api.post(`/violations/${v.violation_id}/clear`);
      toast('Violation cleared.');
    } catch (err) { toast(errorMessage(err), 'error'); }
    onChanged();
  };

  return (
    <section className="card">
      <div className="card-head">
        <h2>Violations <span className={`badge ${full ? 'bad' : ''}`}>{member.active_violations} of {member.max_violations} active</span></h2>
        {!own && <button className="btn small ghost" disabled={full} onClick={() => setAdding(true)}>Record violation</button>}
      </div>
      {member.violations.length === 0 ? <p className="empty">No violations on record.</p> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Reason</th><th>Details</th><th>Recorded</th><th>Status</th>{isLibrarian && <th><span className="sr-only">Actions</span></th>}</tr></thead>
            <tbody>
              {member.violations.map((v) => (
                <tr key={v.violation_id} className={v.cleared_at ? 'cleared-row' : ''}>
                  <td><strong>{REASONS[v.reason]}</strong></td>
                  <td className="wrap-cell">{v.title && <small className="handler">Loan #{v.borrow_id}: {v.title}</small>}{v.note || (v.title ? '' : '—')}</td>
                  <td>{formatDate(v.recorded_at)}{v.recorded_by_name && <small className="handler">by {v.recorded_by_name}</small>}</td>
                  <td>
                    <span className={`badge ${v.cleared_at ? 'good' : 'bad'}`}>{v.cleared_at ? 'Cleared' : 'Active'}</span>
                    {v.cleared_at && <small className="handler">{formatDate(v.cleared_at)}{v.cleared_by_name ? ` by ${v.cleared_by_name}` : ''}</small>}
                  </td>
                  {isLibrarian && <td className="row-actions">{!v.cleared_at && <button className="btn small ghost" onClick={() => clear(v)}>Clear</button>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {adding && <ViolationForm member={member} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); onChanged(); }} />}
    </section>
  );
}
