import { useId, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { login, register } from '../api.js';
import { nextPath, useAuth } from '../auth.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import PageLoader from '../components/PageLoader.jsx';

const SHELTER = 'https://england.shelter.org.uk/housing_advice';
const CITIZENS_ADVICE = 'https://www.citizensadvice.org.uk/housing/';

// Same rules the server checks for new passwords.
const PASSWORD_RULES = [
  { label: '10+ characters', test: (p) => p.length >= 10 },
  { label: 'A lowercase letter', test: (p) => /[a-z]/.test(p) },
  { label: 'A capital letter', test: (p) => /[A-Z]/.test(p) },
  { label: 'A number', test: (p) => /[0-9]/.test(p) },
  { label: 'A special character', test: (p) => /[^A-Za-z0-9]/.test(p) },
];

const inputClass =
  'w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-slate-900 ' +
  'placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none ' +
  'focus:ring-2 focus:ring-teal-600/20';

// One form used for both Sign up and Log in.
export default function AuthForm({ mode }) {
  const isRegister = mode === 'register';
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const { search } = useLocation();
  const [name, setName] = useState('');
  const [postcode, setPostcode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const id = useId();

  async function onSubmit(e) {
    e.preventDefault();
    setError(null);
    if (isRegister && !PASSWORD_RULES.every((r) => r.test(password))) {
      setError('Your password needs everything in the list below it.');
      return;
    }
    setBusy(true);
    try {
      const data = isRegister
        ? await register({ name, email, password, postcode })
        : await login(email, password);
      setUser(data.user);
      // Keep the loader up: Home shows its own loader as it opens.
      navigate(nextPath(search));
    } catch (err) {
      const f = err.fields || {};
      setError(f.name?.[0] || f.postcode?.[0] || f.email?.[0] || f.password?.[0] || err.message);
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      {/* While signing up or logging in (the free server can take a few
          seconds, more if it was asleep), cover the form with a loader. */}
      {busy && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/85 backdrop-blur-sm" role="status">
          <PageLoader label={isRegister ? 'Creating your account' : 'Logging you in'} />
        </div>
      )}
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-xl shadow-slate-900/5 ring-1 ring-slate-900/5">
        <div className="px-7 py-7 sm:px-9">
          <h1 className="text-2xl font-bold text-slate-900">
            {isRegister ? 'Create your account' : 'Welcome back'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {isRegister
              ? 'Start understanding your tenancy agreement in minutes.'
              : 'Log in to see your tenancy and key dates.'}
          </p>

          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            {isRegister && (
              <div className="grid gap-4 sm:grid-cols-[1fr_8.5rem]">
                <div className="space-y-1.5">
                  <label htmlFor={`${id}-name`} className="block text-sm font-medium text-slate-800">
                    Full name
                  </label>
                  <input
                    id={`${id}-name`}
                    required
                    maxLength={80}
                    autoComplete="name"
                    placeholder="Sam Taylor"
                    className={inputClass}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor={`${id}-postcode`} className="block text-sm font-medium text-slate-800">
                    Postcode <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <input
                    id={`${id}-postcode`}
                    maxLength={8}
                    autoComplete="postal-code"
                    placeholder="M1 1AE"
                    className={`${inputClass} uppercase placeholder:normal-case`}
                    value={postcode}
                    onChange={(e) => setPostcode(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor={`${id}-email`} className="block text-sm font-medium text-slate-800">
                Email address
              </label>
              <input
                id={`${id}-email`}
                type="email"
                required
                autoComplete="email"
                placeholder="sam.renter@example.com"
                className={inputClass}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor={`${id}-password`} className="block text-sm font-medium text-slate-800">
                Password
              </label>
              <div className="relative">
                <input
                  id={`${id}-password`}
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={isRegister ? 10 : undefined}
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  aria-describedby={isRegister ? `${id}-password-hint` : undefined}
                  className={`${inputClass} pr-11`}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-slate-500 hover:text-slate-800"
                >
                  {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              </div>
              {isRegister && (
                <ul id={`${id}-password-hint`} className="grid grid-cols-2 gap-x-3 gap-y-0.5 pt-0.5 text-xs">
                  {PASSWORD_RULES.map((rule) => {
                    const ok = rule.test(password);
                    return (
                      <li
                        key={rule.label}
                        className={`flex items-center gap-1.5 ${ok ? 'text-teal-700' : 'text-slate-500'}`}
                      >
                        {ok ? <TickIcon /> : <InfoIcon />}
                        {rule.label}
                        <span className="sr-only">{ok ? '(done)' : '(needed)'}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {isRegister && (
              <label className="flex items-start gap-3 text-sm text-slate-600">
                <input
                  type="checkbox"
                  required
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-teal-700"
                />
                <span>
                  I understand LeaseSync explains my tenancy agreement and is not legal advice.
                </span>
              </label>
            )}

            {error && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 font-semibold text-white shadow-sm hover:bg-teal-800 focus:outline-none focus:ring-2 focus:ring-teal-600/40 disabled:opacity-60"
            >
              {busy ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" aria-hidden="true" />
                  {isRegister ? 'Creating your account…' : 'Logging in…'}
                </>
              ) : (
                <>
                  {isRegister ? 'Create account' : 'Log in'}
                  <ArrowIcon />
                </>
              )}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-slate-600">
            {isRegister ? 'Already have an account? ' : 'New to LeaseSync? '}
            <Link
              to={`${isRegister ? '/login' : '/register'}${nextPath(search) === '/' ? '' : search}`}
              className="font-medium text-teal-700 hover:text-teal-800 hover:underline"
            >
              {isRegister ? 'Log in' : 'Create an account'}
            </Link>
          </p>
        </div>

        <p className="border-t border-slate-100 bg-slate-50 px-7 py-4 text-center text-xs leading-relaxed text-slate-500">
          LeaseSync explains your agreement; it isn't legal advice. Get help from{' '}
          <a href={SHELTER} target="_blank" rel="noreferrer" className="font-medium text-teal-700 hover:underline">
            Shelter
          </a>{' '}
          or{' '}
          <a href={CITIZENS_ADVICE} target="_blank" rel="noreferrer" className="font-medium text-teal-700 hover:underline">
            Citizens Advice
          </a>
          .{' '}
          <Link to="/privacy" className="font-medium text-teal-700 hover:underline">Privacy</Link>
        </p>
      </div>
    </AuthLayout>
  );
}

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

function EyeIcon() {
  return (
    <svg {...iconProps} className="h-5 w-5">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}
function EyeOffIcon() {
  return (
    <svg {...iconProps} className="h-5 w-5">
      <path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.2 3.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M2 2l20 20" />
    </svg>
  );
}
function InfoIcon() {
  return (
    <svg {...iconProps} className="h-3.5 w-3.5">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4M12 8h.01" />
    </svg>
  );
}
function TickIcon() {
  return (
    <svg {...iconProps} className="h-3.5 w-3.5">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}
function ArrowIcon() {
  return (
    <svg {...iconProps} className="h-4 w-4">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}
