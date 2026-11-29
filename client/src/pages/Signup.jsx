import { useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../api';
import { ErrorBox, Field } from '../components/ui';
import Icon from '../components/Icon';

const STUDENT_EMPTY = { full_name: '', email: '', phone: '', password: '', confirm: '' };
const STAFF_EMPTY = { full_name: '', username: '', password: '', confirm: '' };

function RoleCard({ icon, title, description, active, onClick }) {
  return (
    <button type="button" className={`role-card${active ? ' active' : ''}`} onClick={onClick}>
      <span className="role-icon"><Icon name={icon} size={28} /></span>
      <strong>{title}</strong>
      <small>{description}</small>
      {active && <span className="role-check">✓</span>}
    </button>
  );
}

export default function Signup() {
  const [role, setRole] = useState(null); // null = choosing, 'STUDENT' | 'STAFF'
  const [studentForm, setStudentForm] = useState(STUDENT_EMPTY);
  const [staffForm, setStaffForm] = useState(STAFF_EMPTY);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState('');
  const [busy, setBusy] = useState(false);

  const form = role === 'STAFF' ? staffForm : studentForm;
  const setForm = role === 'STAFF' ? setStaffForm : setStudentForm;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const selectRole = (r) => {
    setRole(r);
    setErrors({});
    setMessage('');
  };

  const submit = async (e) => {
    e.preventDefault();
    const found = {};

    if (role === 'STUDENT') {
      if (form.full_name.trim().length < 2) found.full_name = 'Enter your full name.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) found.email = 'Enter a valid email address.';
      const digits = form.phone.replace(/\D/g, '').length;
      if (!/^\+?[\d\s()-]+$/.test(form.phone.trim()) || digits < 7 || digits > 15) found.phone = 'Enter 7 to 15 digits.';
    } else {
      if (form.full_name.trim().length < 2) found.full_name = 'Enter your full name.';
      if (!/^[a-z0-9._@-]{3,190}$/i.test(form.username?.trim())) found.username = 'Username must be 3–190 characters (letters, numbers, ., _, -, @).';
    }
    if (form.password.length < 8) found.password = 'At least 8 characters.';
    if (form.confirm !== form.password) found.confirm = 'Passwords do not match.';

    setErrors(found);
    setMessage('');
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const { confirm, ...body } = form;
      body.requested_role = role;
      const { data } = await api.post('/signups', body);
      setSent(data.message);
    } catch (err) {
      setErrors(err.response?.data?.fields || {});
      setMessage(errorMessage(err));
    }
    setBusy(false);
  };

  const input = (key, label, props = {}) => (
    <Field label={label} error={errors[key]}><input value={form[key] || ''} onChange={set(key)} {...props} /></Field>
  );

  return (
    <div className="login">
      <section className="login-hero">
        <span className="brand-mark large animate-float">P</span>
        <h1>PageFlow</h1>
        <p>Create your account to access the library system. Choose your role below.</p>
      </section>
      <section className="login-panel">
        {sent ? (
          <div className="card login-card animate-pop" role="status">
            <div className="success-icon">✓</div>
            <h2>Waiting for approval</h2>
            <p>{sent}</p>
            <Link className="btn primary block" to="/login">Back to sign in</Link>
          </div>
        ) : !role ? (
          <div className="card login-card role-picker animate-slide-up">
            <h2>Choose your role</h2>
            <p className="muted">What type of account would you like to create?</p>
            <div className="role-cards">
              <RoleCard
                icon="user"
                title="Student"
                description="Browse the catalogue, borrow books, and track your reading history."
                active={false}
                onClick={() => selectRole('STUDENT')}
              />
              <RoleCard
                icon="members"
                title="Staff"
                description="Manage books, handle loans, approve student accounts, and more."
                active={false}
                onClick={() => selectRole('STAFF')}
              />
            </div>
            <p className="auth-switch">Already have an account? <Link to="/login">Sign in</Link></p>
          </div>
        ) : (
          <form className="card login-card animate-slide-up" onSubmit={submit} noValidate>
            <button type="button" className="back-link" onClick={() => setRole(null)}>
              <Icon name="close" size={14} /> Change role
            </button>
            <div className="role-badge-header">
              <span className={`badge ${role === 'STAFF' ? 'info' : ''}`}>
                {role === 'STAFF' ? '👤 Staff account' : '🎓 Student account'}
              </span>
            </div>
            <h2>Create your account</h2>
            <p className="muted">
              {role === 'STUDENT'
                ? 'You will sign in with your email after a librarian approves your request.'
                : 'You will sign in with your username after a librarian approves your request.'}
            </p>
            {message && <ErrorBox message={message} />}

            {input('full_name', 'Full name', { autoComplete: 'name', maxLength: 150, autoFocus: true })}

            {role === 'STUDENT' ? (
              <>
                {input('email', 'Email', { type: 'email', autoComplete: 'email', maxLength: 190 })}
                {input('phone', 'Phone', { type: 'tel', autoComplete: 'tel', maxLength: 20 })}
              </>
            ) : (
              <>
                {input('username', 'Username', { autoComplete: 'username', maxLength: 190, placeholder: 'e.g. john.doe' })}
              </>
            )}

            {input('password', 'Password', { type: 'password', autoComplete: 'new-password' })}
            {input('confirm', 'Confirm password', { type: 'password', autoComplete: 'new-password' })}

            <button className="btn primary block" disabled={busy}>
              {busy ? 'Sending…' : 'Request account'}
            </button>
            <p className="auth-switch">Already have an account? <Link to="/login">Sign in</Link></p>
          </form>
        )}
      </section>
    </div>
  );
}
