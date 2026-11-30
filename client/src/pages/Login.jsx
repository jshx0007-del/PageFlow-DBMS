import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { errorMessage } from '../api';
import { ErrorBox, Field } from '../components/ui';

export default function Login() {
  const { signIn } = useAuth();
  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!form.username.trim() || !form.password) return setError('Enter your username and password.');
    setBusy(true);
    setError('');
    try {
      await signIn(form.username, form.password);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
    return undefined;
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="login">
      <section className="login-hero">
        <span className="brand-mark large">P</span>
        <h1>PageFlow</h1>
        <p>A library management system built on a normalized MySQL database: catalogue, members and circulation, with the schema open to explore.</p>
      </section>
      <section className="login-panel">
        <form className="card login-card" onSubmit={submit} noValidate>
          <h2>Sign in</h2>
          <p className="muted">Librarians use their username. Staff and students use their email.</p>
          {error && <ErrorBox message={error} />}
          <Field label="Username or email">
            <input value={form.username} onChange={set('username')} autoComplete="username" autoFocus />
          </Field>
          <Field label="Password">
            <input type="password" value={form.password} onChange={set('password')} autoComplete="current-password" />
          </Field>
          <button className="btn primary block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <p className="auth-switch">New student? <Link to="/signup">Create an account</Link></p>
        </form>
      </section>
    </div>
  );
}
