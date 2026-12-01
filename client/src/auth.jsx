import { createContext, useContext, useEffect, useState } from 'react';
import { Navigate } from 'react-router';
import { getMe } from './api.js';
import PageLoader from './components/PageLoader.jsx';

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

// Logged-in users who open /login or /register go straight to Home.
// Waits for the first "who am I" check, so a slow check can't log out
// someone who has just signed in.
export function GuestOnly({ children }) {
  const { user } = useAuth();
  if (user === undefined) return <PageLoader fullScreen />;
  if (user) return <Navigate to="/" replace />;
  return children;
}

// Wrap a page with this to send logged-out visitors to /login.
export function RequireLogin({ children }) {
  const { user } = useAuth();
  if (user === undefined) return <PageLoader fullScreen />;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}
