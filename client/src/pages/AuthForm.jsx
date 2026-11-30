import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { login, register } from '../api.js';
import { useAuth } from '../auth.jsx';
import Field, { buttonClass, inputClass } from '../components/Field.jsx';

// One form used for both Register and Login.
export default function AuthForm({ mode }) {
  const isRegister = mode === 'register';
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await (isRegister ? register : login)(email, password);
      setUser(data.user);
      navigate('/tenancy');
    } catch (err) {
      setError(err.fields?.password?.[0] || err.fields?.email?.[0] || err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-sm space-y-6">
      <h1 className="text-2xl font-semibold text-slate-900">
        {isRegister ? 'Create your account' : 'Log in'}
      </h1>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Email">
          <input
            type="email"
            required
            autoComplete="email"
            className={inputClass}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Password">
          <input
            type="password"
            required
            minLength={isRegister ? 10 : undefined}
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            className={inputClass}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {isRegister && <p className="text-sm text-slate-500">At least 10 characters.</p>}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className={buttonClass}>
          {isRegister ? 'Create account' : 'Log in'}
        </button>
      </form>
      <p className="text-sm text-slate-600">
        {isRegister ? (
          <>Already have an account? <Link className="underline" to="/login">Log in</Link></>
        ) : (
          <>New here? <Link className="underline" to="/register">Create an account</Link></>
        )}
      </p>
    </div>
  );
}
