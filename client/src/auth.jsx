import { createContext, useContext, useEffect, useState } from 'react';
import { Navigate } from 'react-router';
import { getMe } from './api.js';

// Who is logged in, shared with every page.
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // undefined = still checking, null = logged out, object = logged in
  const [user, setUser] = useState(undefined);

  useEffect(() => {
    getMe()
      .then((data) => setUser(data.user))
      .catch(() => setUser(null));
  }, []);

  return <AuthContext.Provider value={{ user, setUser }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

// Wrap a page with this to send logged-out visitors to /login.
export function RequireLogin({ children }) {
  const { user } = useAuth();
  if (user === undefined) return <p className="p-4 text-slate-600">Loading…</p>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}
