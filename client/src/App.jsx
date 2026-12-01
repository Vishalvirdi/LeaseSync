import { useEffect, useState } from 'react';
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useNavigate } from 'react-router';
import { getHealth, logout } from './api.js';
import { AuthProvider, GuestOnly, RequireLogin, useAuth } from './auth.jsx';
import AuthForm from './pages/AuthForm.jsx';
import MyTenancy from './pages/MyTenancy.jsx';

function Home() {
  // 'checking' → 'ok' or 'down'
  const [status, setStatus] = useState('checking');
  const { user } = useAuth();

  useEffect(() => {
    getHealth()
      .then((data) => setStatus(data.ok ? 'ok' : 'down'))
      .catch(() => setStatus('down'));
  }, []);

  const label = { checking: 'Checking API…', ok: 'API ok', down: 'API down' }[status];
  const colour = {
    checking: 'bg-slate-100 text-slate-700',
    ok: 'bg-emerald-100 text-emerald-800',
    down: 'bg-red-100 text-red-800',
  }[status];

  return (
    <div className="text-center space-y-4 pt-16">
      <h1 className="text-3xl font-semibold text-slate-900">LeaseSync</h1>
      <p className="text-slate-600">Your tenancy, as a calm calendar.</p>
      <p role="status" className={`inline-block rounded-full px-4 py-1 text-sm font-medium ${colour}`}>
        {label}
      </p>
      <p>
        <Link className="underline text-emerald-800" to={user ? '/tenancy' : '/register'}>
          {user ? 'Go to my tenancy' : 'Get started'}
        </Link>
      </p>
    </div>
  );
}

function Header() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const [logoutFailed, setLogoutFailed] = useState(false);

  async function onLogout() {
    setLogoutFailed(false);
    try {
      await logout();
    } catch {
      setLogoutFailed(true); // still logged in on the server: keep the user
      return;
    }
    setUser(null);
    navigate('/login');
  }

  return (
    <header className="border-b border-slate-200 bg-white">
      <nav className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
        <Link to="/" aria-label="LeaseSync home">
          <img src="/leasesync-logo/leasesync-logo.svg" alt="LeaseSync" className="-ml-2 h-9 w-auto" />
        </Link>
        {user ? (
          <div className="flex items-center gap-4 text-sm">
            <Link to="/tenancy">My tenancy</Link>
            {logoutFailed && (
              <span role="alert" className="text-red-700">Couldn't log out.</span>
            )}
            <button onClick={onLogout} className="underline">
              {logoutFailed ? 'Try again' : 'Log out'}
            </button>
          </div>
        ) : (
          user === null && (
            <div className="flex items-center gap-4 text-sm">
              <Link to="/login">Log in</Link>
              <Link to="/register">Register</Link>
            </div>
          )
        )}
      </nav>
    </header>
  );
}

// Header and page column for every page except Sign up and Log in.
function AppShell() {
  return (
    <div className="min-h-screen bg-slate-50">
      <Header />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Full-screen pages with their own split layout. */}
          <Route path="/register" element={<GuestOnly><AuthForm mode="register" /></GuestOnly>} />
          <Route path="/login" element={<GuestOnly><AuthForm mode="login" /></GuestOnly>} />

          <Route element={<AppShell />}>
            <Route path="/" element={<Home />} />
            <Route path="/tenancy" element={<RequireLogin><MyTenancy /></RequireLogin>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
