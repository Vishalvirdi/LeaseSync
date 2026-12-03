import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AuthProvider, GuestOnly, RequireLogin } from './auth.jsx';
import AppShell from './components/AppShell.jsx';
import { TenancyProvider } from './tenancy.jsx';
import AuthForm from './pages/AuthForm.jsx';
import Calendar from './pages/Calendar.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Documents from './pages/Documents.jsx';
import Review from './pages/Review.jsx';
import Clauses from './pages/Clauses.jsx';
import Ask from './pages/Ask.jsx';
import MyTenancy from './pages/MyTenancy.jsx';
import Settings from './pages/Settings.jsx';
import Join from './pages/Join.jsx';
import Privacy from './pages/Privacy.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Full-screen pages with their own split layout. */}
          <Route path="/register" element={<GuestOnly><AuthForm mode="register" /></GuestOnly>} />
          <Route path="/login" element={<GuestOnly><AuthForm mode="login" /></GuestOnly>} />
          {/* Stage 11: an invite link. Works logged in or out. */}
          <Route path="/join/:token" element={<Join />} />
          {/* Stage 12: public privacy page. */}
          <Route path="/privacy" element={<Privacy />} />

          {/* Everything else needs a login and uses the sidebar layout. */}
          <Route element={<RequireLogin><TenancyProvider><AppShell /></TenancyProvider></RequireLogin>}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/calendar" element={<Calendar />} />
            <Route path="/documents" element={<Documents />} />
            <Route path="/review" element={<Review />} />
            <Route path="/clauses" element={<Clauses />} />
            <Route path="/ask" element={<Ask />} />
            <Route path="/tenancy" element={<MyTenancy />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
