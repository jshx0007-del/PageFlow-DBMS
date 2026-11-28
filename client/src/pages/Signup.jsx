import { useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../api';
import { ErrorBox, Field } from '../components/ui';

const EMPTY = { full_name: '', email: '', phone: '', password: '', confirm: '' };

export default function Signup() {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (form.full_name.trim().length < 2) found.full_name = 'Enter your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) found.email = 'Enter a valid email address.';
    const digits = form.phone.replace(/\D/g, '').length;
    if (!/^\+?[\d\s()-]+$/.test(form.phone.trim()) || digits < 7 || digits > 15) found.phone = 'Enter 7 to 15 digits.';
    if (form.password.length < 8) found.password = 'At least 8 characters.';
    if (form.confirm !== form.password) found.confirm = 'Passwords do not match.';
    setErrors(found);
    setMessage('');
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const { confirm, ...body } = form;
      const { data } = await api.post('/signups', body);
      setSent(data.message);
      setForm(EMPTY);
    } catch (err) {
      setErrors(err.response?.data?.fields || {});
      setMessage(errorMessage(err));
    }
    setBusy(false);
  };

  const input = (key, label, props = {}) => (
    <Field label={label} error={errors[key]}><input value={form[key]} onChange={set(key)} {...props} /></Field>
  );

  return (
    <div className="login">
      <section className="login-hero">
        <span className="brand-mark large">P</span>
        <h1>PageFlow</h1>
        <p>Students can request an account here. A librarian reviews each request before it can be used.</p>
      </section>
      <section className="login-panel">
        {sent ? (
          <div className="card login-card" role="status">
            <h2>Waiting for approval</h2>
            <p>{sent}</p>
            <Link className="btn primary block" to="/login">Back to sign in</Link>
          </div>
        ) : (
          <form className="card login-card" onSubmit={submit} noValidate>
            <h2>Create a student account</h2>
            <p className="muted">You will sign in with your email.</p>
            {message && <ErrorBox message={message} />}
            {input('full_name', 'Full name', { autoComplete: 'name', maxLength: 150, autoFocus: true })}
            {input('email', 'Email', { type: 'email', autoComplete: 'email', maxLength: 190 })}
            {input('phone', 'Phone', { type: 'tel', autoComplete: 'tel', maxLength: 20 })}
            {input('password', 'Password', { type: 'password', autoComplete: 'new-password' })}
            {input('confirm', 'Confirm password', { type: 'password', autoComplete: 'new-password' })}
            <button className="btn primary block" disabled={busy}>{busy ? 'Sending…' : 'Request account'}</button>
            <p className="auth-switch">Already have an account? <Link to="/login">Sign in</Link></p>
          </form>
        )}
      </section>
    </div>
  );
}
