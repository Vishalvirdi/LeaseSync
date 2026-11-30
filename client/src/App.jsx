import { useEffect, useState } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate } from 'react-router';
import { getHealth, logout } from './api.js';
import { AuthProvider, RequireLogin, useAuth } from './auth.jsx';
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

  async function onLogout() {
    await logout();
    setUser(null);
    navigate('/login');
  }

  return (
    <header className="border-b border-slate-200 bg-white">
      <nav className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
        <Link to="/" className="font-semibold text-slate-900">LeaseSync</Link>
        {user ? (
          <div className="flex items-center gap-4 text-sm">
            <Link to="/tenancy">My tenancy</Link>
            <button onClick={onLogout} className="underline">Log out</button>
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

// Logged-in users who open /login or /register go straight to their tenancy.
function GuestOnly({ children }) {
  const { user } = useAuth();
  if (user) return <Navigate to="/tenancy" replace />;
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <div className="min-h-screen bg-slate-50">
          <Header />
          <main className="mx-auto max-w-3xl px-4 py-8">
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/register" element={<GuestOnly><AuthForm mode="register" /></GuestOnly>} />
              <Route path="/login" element={<GuestOnly><AuthForm mode="login" /></GuestOnly>} />
              <Route path="/tenancy" element={<RequireLogin><MyTenancy /></RequireLogin>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>
      </AuthProvider>
    </BrowserRouter>
  );
}
