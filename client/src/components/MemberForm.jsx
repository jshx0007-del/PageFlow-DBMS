import { useState } from 'react';
import api, { errorMessage } from '../api';
import { useFeedback } from './Feedback';
import Modal from './Modal';
import { ErrorBox, Field } from './ui';
import { titleCase } from '../format';

export const TYPES = ['STUDENT', 'FACULTY', 'PUBLIC', 'PREMIUM'];

export default function MemberForm({ member, onClose, onSaved }) {
  const [form, setForm] = useState({
    full_name: member?.full_name || '', email: member?.email || '', phone: member?.phone || '',
    membership_type: member?.membership_type || 'STUDENT', registration_date: member?.registration_date || '', password: '',
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const { toast, confirm } = useFeedback();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (form.full_name.trim().length < 2) found.full_name = 'Enter the full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) found.email = 'Enter a valid email address.';
    const digits = form.phone.replace(/\D/g, '').length;
    if (!/^\+?[\d\s()-]+$/.test(form.phone.trim()) || digits < 7 || digits > 15) found.phone = 'Enter 7 to 15 digits.';
    if (!member && form.password && form.password.length < 8) found.password = 'At least 8 characters.';
    setErrors(found);
    setMessage('');
    if (Object.keys(found).length) return;
    if (member?.has_login && form.membership_type !== 'STUDENT') {
      const ok = await confirm({ title: 'Remove student login?', message: 'Changing the membership type away from Student deletes this member’s sign-in.', confirmLabel: 'Change type', danger: true });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const body = { ...form, password: !member && form.membership_type === 'STUDENT' ? form.password : undefined };
      const { data } = member ? await api.put(`/members/${member.member_id}`, body) : await api.post('/members', body);
      toast(member ? 'Member updated.' : 'Member registered.');
      onSaved(data);
    } catch (err) {
      setErrors(err.response?.data?.fields || {});
      setMessage(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={member ? `Edit member #${member.member_id}` : 'Register a member'} onClose={onClose} wide>
      <form onSubmit={submit} noValidate>
        {message && <ErrorBox message={message} />}
        <div className="form-grid">
          <Field label="Full name" error={errors.full_name}><input value={form.full_name} onChange={set('full_name')} maxLength={150} autoFocus /></Field>
          <Field label="Email" error={errors.email}><input type="email" value={form.email} onChange={set('email')} maxLength={190} /></Field>
          <Field label="Phone" error={errors.phone}><input type="tel" value={form.phone} onChange={set('phone')} maxLength={20} /></Field>
          <Field label="Membership type" error={errors.membership_type}>
            <select value={form.membership_type} onChange={set('membership_type')}>{TYPES.map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}</select>
          </Field>
          <Field label="Registration date" error={errors.registration_date} hint={member ? undefined : 'Leave blank for today.'}>
            <input type="date" value={form.registration_date} onChange={set('registration_date')} />
          </Field>
          {!member && form.membership_type === 'STUDENT' && (
            <Field label="Student login password (optional)" error={errors.password} hint="The student signs in with their email.">
              <input type="password" value={form.password} onChange={set('password')} autoComplete="new-password" />
            </Field>
          )}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save member'}</button>
        </div>
      </form>
    </Modal>
  );
}
