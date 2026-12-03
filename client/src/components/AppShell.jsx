import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import PageLoader, { PAGE_LOADER_MS, useMinimumLoading } from './PageLoader.jsx';
import ConfirmDialog from './ConfirmDialog.jsx';
import { logout } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useTenancy } from '../tenancy.jsx';
import {
  CalendarIcon, ChatIcon, FolderIcon, HomeIcon, HouseIcon, LogoutIcon,
  PencilIcon, PhoneIcon, ReviewIcon, SettingsIcon, ShieldIcon,
} from './icons.jsx';

const SHELTER_HELPLINE = '0808 800 4444';

// Pages that exist link normally; later stages show a "Soon" badge.
const NAV = [
  { to: '/', label: 'Home', icon: HomeIcon, end: true },
  { to: '/calendar', label: 'Calendar', icon: CalendarIcon },
  { to: '/tenancy', label: 'My tenancies', icon: PencilIcon },
  { to: '/documents', label: 'Documents', icon: FolderIcon },
  { to: '/review', label: 'Review', icon: ReviewIcon },
  { to: '/clauses', label: 'Clause checks', icon: ShieldIcon },
  { to: '/ask', label: 'Ask', icon: ChatIcon },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
];

const LOADER_LABELS = {
  '/': 'Loading your home',
  '/calendar': 'Loading your calendar',
  '/tenancy': 'Loading your tenancies',
  '/documents': 'Loading your documents',
  '/review': 'Loading your terms',
  '/clauses': 'Loading your checks',
  '/settings': 'Loading your settings',
};
const loaderLabel = (path) => LOADER_LABELS[path] ?? 'Loading';

const initials = (name, email) =>
  (name || email || '?')
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

// Sidebar + top bar around every logged-in page.
export default function AppShell() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const { tenancies, current: tenancy, setCurrentId } = useTenancy();
  // "Log out" asks first; the dialog shows progress and any error.
  const [askLogout, setAskLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState(null);
  const { pathname } = useLocation();
  const pageLoading = useMinimumLoading(false, PAGE_LOADER_MS, pathname);

  function openLogout() {
    setLogoutError(null);
    setAskLogout(true);
  }

  // Runs only after "Yes, log out" is pressed in the dialog.
  async function onLogout() {
    setLoggingOut(true);
    setLogoutError(null);
    try {
      await logout();
    } catch {
      // Still logged in on the server: keep the user, and say so.
      setLogoutError("Couldn't log out. Check your connection and try again.");
      setLoggingOut(false);
      return;
    }
    setAskLogout(false);
    setLoggingOut(false);
    setUser(null);
    navigate('/login');
  }

  const avatar = initials(user?.name, user?.email);

  return (
    <div className="min-h-dvh bg-[#F4F7FB] lg:grid lg:grid-cols-[15rem_1fr]">
      {/* ---- Sidebar (large screens) ---- */}
      <aside className="hidden border-r border-slate-200 bg-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <Link to="/" className="px-5 pt-5 pb-4" aria-label="LeaseSync home">
          <img src="/leasesync-logo/leasesync-logo.svg" alt="LeaseSync" className="-ml-2 h-9 w-auto" />
        </Link>

        {tenancies && tenancies.length > 1 ? (
          // Several tenancies: choose which one Home, Calendar and Documents show.
          <label className="relative mx-4 mb-4 flex items-center gap-3 rounded-xl bg-teal-50 px-3 py-2.5 ring-1 ring-teal-100 hover:bg-teal-100/60">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-teal-700 ring-1 ring-teal-100">
              <HouseIcon className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-slate-900">{tenancy?.nickname}</span>
              <span className="block truncate text-xs text-slate-500">{tenancy?.postcode}</span>
            </span>
            <span aria-hidden="true" className="text-slate-500">▾</span>
            <select
              aria-label="Current tenancy"
              value={tenancy?.id ?? ''}
              onChange={(e) => setCurrentId(e.target.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            >
              {tenancies.map((t) => (
                <option key={t.id} value={t.id}>{t.nickname} · {t.postcode}</option>
              ))}
            </select>
          </label>
        ) : (
          <Link
            to="/tenancy"
            className="mx-4 mb-4 flex items-center gap-3 rounded-xl bg-teal-50 px-3 py-2.5 ring-1 ring-teal-100 hover:bg-teal-100/60"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-teal-700 ring-1 ring-teal-100">
              <HouseIcon className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-slate-900">
                {tenancy?.nickname ?? 'No tenancy yet'}
              </span>
              <span className="block truncate text-xs text-slate-500">
                {tenancy ? tenancy.postcode : 'Add your tenancy'}
              </span>
            </span>
          </Link>
        )}

        <nav className="flex-1 space-y-0.5 px-3" aria-label="Main">
          {NAV.map(({ to, label, icon: Icon, end, soon }) =>
            soon ? (
              <span
                key={label}
                aria-disabled="true"
                className="flex cursor-default items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-400"
              >
                <Icon className="h-4.5 w-4.5" />
                {label}
                <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Soon
                </span>
              </span>
            ) : (
              <NavLink
                key={label}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
                    isActive
                      ? 'bg-teal-100/70 text-teal-900 shadow-[inset_3px_0_0] shadow-teal-700'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`
                }
              >
                <Icon className="h-4.5 w-4.5" />
                {label}
              </NavLink>
            )
          )}
        </nav>

        <div className="border-t border-slate-200 p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-700 text-sm font-semibold text-white">
              {avatar}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-slate-900">{user?.name || 'You'}</span>
              <span className="block truncate text-xs text-slate-500">{user?.email}</span>
            </span>
          </div>
          <button
            onClick={openLogout}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-sm text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
          >
            <LogoutIcon className="h-4 w-4" />
            Log out
          </button>
        </div>
      </aside>

      {/* ---- Main column ---- */}
      <div className="min-w-0">
        <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-3 sm:px-6">
            <Link to="/" className="lg:hidden" aria-label="LeaseSync home">
              <img src="/leasesync-logo/leasesync-icon.svg" alt="" className="h-8 w-8" />
            </Link>
            <p className="flex min-w-0 items-center gap-2 text-sm text-slate-700">
              <HouseIcon className="hidden h-4 w-4 shrink-0 text-slate-400 sm:block" />
              <span className="truncate">
                {tenancy ? `${tenancy.nickname} · ${tenancy.postcode}` : 'LeaseSync'}
              </span>
            </p>
            <a
              href={`tel:${SHELTER_HELPLINE.replace(/\s/g, '')}`}
              className="ml-auto flex shrink-0 items-center gap-2 rounded-full bg-slate-50 px-3 py-1.5 text-xs text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
            >
              <PhoneIcon className="h-3.5 w-3.5 text-teal-700" />
              <span className="hidden sm:inline">Shelter helpline:</span>
              <span className="font-semibold text-slate-900">{SHELTER_HELPLINE}</span>
            </a>
            <span
              title={user?.name || user?.email}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-700 text-xs font-semibold text-white"
            >
              {avatar}
            </span>
          </div>

          {/* Small screens: the sidebar is hidden, so show the links here. */}
          <nav className="flex gap-1 overflow-x-auto px-3 pb-2 text-sm lg:hidden" aria-label="Main (mobile)">
            {NAV.filter((n) => !n.soon).map(({ to, label, end }) => (
              <NavLink
                key={label}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `shrink-0 rounded-full px-3 py-1 ${isActive ? 'bg-teal-100 text-teal-900' : 'text-slate-600'}`
                }
              >
                {label}
              </NavLink>
            ))}
            <button onClick={openLogout} className="ml-auto shrink-0 rounded-full px-3 py-1 text-slate-600">
              Log out
            </button>
          </nav>
        </header>

        <main className="px-4 py-6 sm:px-6 lg:px-8">
          {/* On every tab switch: a centred loader for PAGE_LOADER_MS. The page
              loads underneath (hidden), so its data is ready when it shows. */}
          {pageLoading && <PageLoader label={loaderLabel(pathname)} />}
          <div className={pageLoading ? 'hidden' : undefined}>
            <Outlet />
          </div>
        </main>
      </div>

      <ConfirmDialog
        open={askLogout}
        tone="primary"
        title="Log out of LeaseSync?"
        message="You'll need your email and password to log back in."
        confirmLabel="Yes, log out"
        busy={loggingOut}
        error={logoutError}
        onConfirm={onLogout}
        onCancel={() => setAskLogout(false)}
      />
    </div>
  );
}
