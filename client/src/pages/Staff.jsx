import { useState } from 'react';
import api, { errorMessage } from '../api';
import { useApi } from '../hooks';
import { useFeedback } from '../components/Feedback';
import Modal from '../components/Modal';
import Icon from '../components/Icon';
import { ErrorBox, Field, PageHeader, Spinner } from '../components/ui';
import { formatDate } from '../format';

/** Add, edit and password-reset share one dialog. */
function StaffForm({ mode, staff, onClose, onSaved }) {
  const [form, setForm] = useState({ full_name: staff?.full_name || '', email: staff?.email || '', phone: staff?.phone || '', password: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const { toast } = useFeedback();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const details = mode !== 'password';
  const secret = mode !== 'edit';
  const title = { add: 'Add staff member', edit: 'Edit staff details', password: `Reset password for ${staff?.full_name}` }[mode];

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (details) {
      if (form.full_name.trim().length < 2) found.full_name = 'Enter the full name.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) found.email = 'Enter a valid email address.';
      const digits = form.phone.replace(/\D/g, '').length;
      if (!/^\+?[\d\s()-]+$/.test(form.phone.trim()) || digits < 7 || digits > 15) found.phone = 'Enter 7 to 15 digits.';
    }
    if (secret && form.password.length < 8) found.password = 'At least 8 characters.';
    setErrors(found);
    setMessage('');
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      if (mode === 'add') await api.post('/staff', form);
      else if (mode === 'edit') await api.put(`/staff/${staff.staff_id}`, form);
      else await api.put(`/staff/${staff.staff_id}/password`, { password: form.password });
      toast({ add: 'Staff account created.', edit: 'Staff details saved.', password: 'Password reset.' }[mode]);
      onSaved();
    } catch (err) {
      setErrors(err.response?.data?.fields || {});
      setMessage(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={title} onClose={onClose} wide={details}>
      <form onSubmit={submit} noValidate>
        {message && <ErrorBox message={message} />}
        <div className={details ? 'form-grid' : ''}>
          {details && <Field label="Full name" error={errors.full_name}><input value={form.full_name} onChange={set('full_name')} maxLength={150} autoFocus /></Field>}
          {details && <Field label="Email" error={errors.email} hint="Used to sign in."><input type="email" value={form.email} onChange={set('email')} maxLength={190} /></Field>}
          {details && <Field label="Phone" error={errors.phone}><input type="tel" value={form.phone} onChange={set('phone')} maxLength={20} /></Field>}
          {secret && <Field label={mode === 'add' ? 'Password' : 'New password'} error={errors.password}><input type="password" value={form.password} onChange={set('password')} autoComplete="new-password" /></Field>}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Staff() {
  const { data, error, reload } = useApi('/staff');
  const { toast, confirm } = useFeedback();
  const [modal, setModal] = useState(null);

  const setActive = async (s, active) => {
    const ok = await confirm(active
      ? { title: 'Reactivate account?', message: `${s.full_name} will be able to sign in again.`, confirmLabel: 'Reactivate' }
      : { title: 'Deactivate account?', message: `${s.full_name} will lose access immediately. Their past activity is kept.`, confirmLabel: 'Deactivate', danger: true });
    if (!ok) return;
    try {
      await api.put(`/staff/${s.staff_id}/status`, { active });
      toast(active ? 'Account reactivated.' : 'Account deactivated.');
    } catch (err) { toast(errorMessage(err), 'error'); }
    reload();
  };

  return (
    <>
      <PageHeader title="Staff management" subtitle="Staff manage books, loans and violations. Member accounts stay with the librarian.">
        <button className="btn primary" onClick={() => setModal({ mode: 'add' })}><Icon name="plus" size={16} />Add staff</button>
      </PageHeader>
      <section className="card">
        {error && <ErrorBox message={error} onRetry={reload} />}
        {!data ? !error && <Spinner /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Staff member</th><th>Phone</th><th>Joined</th><th>Activity</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {data.rows.map((s) => (
                  <tr key={s.staff_id}>
                    <td className="primary-cell"><strong>{s.full_name}</strong><small>{s.email}</small></td>
                    <td>{s.phone}</td>
                    <td>{formatDate(s.joined_date)}</td>
                    <td>{s.books_issued} issued · {s.returns_processed} returned<small className="handler">{s.violations_recorded} violation{s.violations_recorded === 1 ? '' : 's'} recorded</small></td>
                    <td><span className={`badge ${s.is_active ? 'good' : 'bad'}`}>{s.is_active ? 'Active' : 'Deactivated'}</span></td>
                    <td className="row-actions">
                      <button className="btn small ghost" onClick={() => setModal({ mode: 'edit', staff: s })}>Edit</button>
                      <button className="btn small ghost" onClick={() => setModal({ mode: 'password', staff: s })}>Reset password</button>
                      <button className={`btn small ghost${s.is_active ? ' danger-text' : ''}`} onClick={() => setActive(s, !s.is_active)}>{s.is_active ? 'Deactivate' : 'Reactivate'}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.rows.length === 0 && <p className="empty">No staff accounts yet.</p>}
          </div>
        )}
      </section>
      {modal && <StaffForm {...modal} onClose={() => setModal(null)} onSaved={() => { setModal(null); reload(); }} />}
    </>
  );
}
