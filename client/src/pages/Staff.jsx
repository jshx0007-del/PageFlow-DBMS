import { useState } from 'react';
import api, { errorMessage } from '../api';
import { useApi, useDebounce } from '../hooks';
import { useFeedback } from '../components/Feedback';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import { ErrorBox, Field, PageHeader, Spinner } from '../components/ui';
import { formatDate } from '../format';

function StaffForm({ staff, onClose, onSaved }) {
  const { toast } = useFeedback();
  const [form, setForm] = useState({ username: staff?.username || '', password: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const validate = () => {
    const e = {};
    const username = form.username.trim().toLowerCase();
    if (!/^[a-z0-9._@-]{3,190}$/.test(username)) {
      e.username = 'Username must be 3 to 190 characters (letters, numbers, ., _, -, @).';
    }
    if (!staff && (form.password.length < 8 || form.password.length > 72)) {
      e.password = 'Password must be 8 to 72 characters.';
    } else if (staff && form.password && (form.password.length < 8 || form.password.length > 72)) {
      e.password = 'Password must be 8 to 72 characters.';
    }
    return e;
  };

  const submit = async (e) => {
    e.preventDefault();
    const clientErrors = validate();
    if (Object.keys(clientErrors).length) return setErrors(clientErrors);
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      const payload = { username: form.username.trim().toLowerCase() };
      if (form.password) payload.password = form.password;
      if (staff) await api.put(`/staff/${staff.user_id}`, payload);
      else await api.post('/staff', payload);
      toast(staff ? 'Staff account updated.' : 'Staff account created.');
      onSaved();
    } catch (err) {
      setMessage(errorMessage(err));
      setErrors(err.response?.data?.fields || {});
    }
    setBusy(false);
    return undefined;
  };

  return (
    <Modal title={staff ? 'Edit staff account' : 'Add staff account'} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        {message && <ErrorBox message={message} />}
        <Field label="Username" error={errors.username}>
          <input
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            autoComplete="off"
            autoFocus
          />
        </Field>
        <Field
          label={staff ? 'New password (leave blank to keep current)' : 'Password'}
          error={errors.password}
        >
          <input
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            autoComplete="new-password"
          />
        </Field>
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Staff() {
  const { toast, confirm } = useFeedback();
  const [term, setTerm] = useState('');
  const [editing, setEditing] = useState(null);
  const q = useDebounce(term);
  const { data, error, loading, reload } = useApi('/staff', { q: q || undefined });

  const remove = async (s) => {
    const ok = await confirm({
      title: 'Remove staff account?',
      message: `${s.username} will lose access immediately.`,
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/staff/${s.user_id}`);
      toast('Staff account removed.');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  return (
    <>
      <PageHeader
        title="Staff management"
        subtitle="Staff accounts can handle loans, book inventory, and student permissions."
      >
        <button className="btn primary" onClick={() => setEditing({})}>
          <Icon name="plus" size={16} />Add staff
        </button>
      </PageHeader>
      <section className="card">
        <div className="toolbar">
          <input
            className="grow"
            type="search"
            placeholder="Search staff by username…"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            aria-label="Search staff"
          />
        </div>
        {error && <ErrorBox message={error} onRetry={reload} />}
        {!data ? !error && <Spinner /> : (
          <div className={`table-wrap${loading ? ' loading' : ''}`}>
            <table>
              <thead>
                <tr><th>ID</th><th>Username</th><th>Created</th><th><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody>
                {data.rows.map((s) => (
                  <tr key={s.user_id}>
                    <td className="muted">{s.user_id}</td>
                    <td className="primary-cell"><strong>{s.username}</strong></td>
                    <td>{formatDate(s.created_at)}</td>
                    <td className="row-actions">
                      <button className="btn small ghost" onClick={() => setEditing(s)}>Edit</button>
                      <button className="btn small ghost danger-text" onClick={() => remove(s)}>Remove</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.rows.length === 0 && <p className="empty">No staff accounts found.</p>}
          </div>
        )}
      </section>
      {editing && (
        <StaffForm
          staff={editing.user_id ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); reload(); }}
        />
      )}
    </>
  );
}
