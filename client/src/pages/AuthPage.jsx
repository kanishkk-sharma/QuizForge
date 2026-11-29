import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { errMsg } from '../api/client';
import { Alert } from '../components/ui';
import { Brand } from '../components/Layout';

export default function AuthPage({ mode }) {
  const isLogin = mode === 'login';
  const { user, login, register } = useAuth();
  const location = useLocation();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={location.state?.from || (user.role === 'admin' ? '/admin' : '/')} replace />;

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const validate = () => {
    const e = {};
    if (!isLogin && form.name.trim().length < 2) e.name = 'Enter your name (at least 2 characters).';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) e.email = 'Enter a valid email address.';
    if (isLogin) {
      if (!form.password) e.password = 'Enter your password.';
    } else if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) {
      e.password = 'Use at least 8 characters, including a letter and a number.';
    }
    return e;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    setServerError('');
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const email = form.email.trim().toLowerCase();
      if (isLogin) await login(email, form.password);
      else await register(form.name.trim(), email, form.password);
      // AuthProvider now holds the user, so the redirect above takes over.
    } catch (err) {
      setServerError(errMsg(err));
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <Brand />
        <h1 style={{ fontSize: '1.5rem' }}>{isLogin ? 'Log in' : 'Create your account'}</h1>
        <p className="muted">{isLogin ? 'Pick up where you left off.' : 'Take timed quizzes and track your scores.'}</p>
        <Alert>{serverError}</Alert>
        <form onSubmit={submit} noValidate>
          {!isLogin && (
            <div className="field">
              <label htmlFor="name">Name</label>
              <input id="name" type="text" autoComplete="name" value={form.name} onChange={set('name')} aria-invalid={!!errors.name} />
              {errors.name && <span className="field-error">{errors.name}</span>}
            </div>
          )}
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" value={form.email} onChange={set('email')} aria-invalid={!!errors.email} />
            {errors.email && <span className="field-error">{errors.email}</span>}
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" type="password" autoComplete={isLogin ? 'current-password' : 'new-password'} value={form.password} onChange={set('password')} aria-invalid={!!errors.password} />
            {errors.password ? <span className="field-error">{errors.password}</span> : !isLogin && <span className="hint">At least 8 characters, with a letter and a number.</span>}
          </div>
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Please wait…' : isLogin ? 'Log in' : 'Create account'}</button>
        </form>
        <p className="muted" style={{ marginTop: '1rem', marginBottom: 0 }}>
          {isLogin ? <>New to QuizForge? <Link to="/register">Create an account</Link></> : <>Already registered? <Link to="/login">Log in</Link></>}
        </p>
        {isLogin && import.meta.env.DEV && (
          <div className="demo-box">
            Seed data accounts:<br />
            Admin: admin@quizforge.com / Admin@123<br />
            User: user@quizforge.com / User@1234
          </div>
        )}
      </div>
    </div>
  );
}
