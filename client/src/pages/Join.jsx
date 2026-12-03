import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { acceptInvite, getInvite } from '../api.js';
import { useAuth } from '../auth.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import PageLoader from '../components/PageLoader.jsx';
import { buttonClass } from '../components/Field.jsx';

// Stage 11: /join/<token>, an invite to a flatmate's household.
// Logged out: sign up or log in first, then come back here (?next=).
// Logged in: "Join" makes you a member and opens the shared tenancy.
export default function Join() {
  const { token } = useParams();
  const { user } = useAuth();
  const [invite, setInvite] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getInvite(token)
      .then(setInvite)
      .catch((err) => setError(err.status === 404 || err.status === 410 || err.status === 400
        ? err.message || 'This invite link is not valid.'
        : "Couldn't open this invite. Try again."));
  }, [token]);

  async function join() {
    setBusy(true);
    setError(null);
    try {
      await acceptInvite(token);
      // A full reload, so everything (tenancies, your role) comes from the
      // household you just joined.
      window.location.assign('/');
    } catch (err) {
      setError(err.message || "Couldn't join. Try again.");
      setBusy(false);
    }
  }

  const next = `?next=${encodeURIComponent(`/join/${token}`)}`;

  return (
    <AuthLayout>
      <div className="w-full max-w-md rounded-2xl bg-white p-7 shadow-xl shadow-slate-900/5 ring-1 ring-slate-900/5">
        <h1 className="text-2xl font-bold text-slate-900">Join a shared tenancy</h1>
        {user === undefined || (!invite && !error) ? (
          <PageLoader label="Opening your invite" />
        ) : error && !invite ? (
          <>
            <p className="mt-3 text-slate-700" role="alert">{error}</p>
            <Link to="/" className={`${buttonClass} mt-5 inline-flex`}>Go to LeaseSync</Link>
          </>
        ) : (
          <>
            <p className="mt-3 text-slate-700">
              You&apos;ve been invited to join <strong data-testid="invite-household">{invite.household}</strong> on LeaseSync.
              You&apos;ll see its tenancy, agreement terms, dates and Ask. Your reminder emails are your own choice.
            </p>
            {user ? (
              <>
                <button onClick={join} disabled={busy} className={`${buttonClass} mt-5 inline-flex items-center gap-2`}>
                  {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" aria-hidden="true" />}
                  {busy ? 'Joining…' : 'Join household'}
                </button>
                {error && <p className="mt-3 text-sm text-red-700" role="alert">{error}</p>}
                <p className="mt-3 text-xs text-slate-500">Logged in as {user.email}.</p>
              </>
            ) : (
              <div className="mt-5 flex flex-wrap gap-3">
                <Link to={`/register${next}`} className={buttonClass}>Create an account</Link>
                <Link to={`/login${next}`} className="rounded-lg px-4 py-2 font-medium text-teal-700 ring-1 ring-teal-700/30 hover:bg-teal-50">
                  Log in
                </Link>
              </div>
            )}
            <p className="mt-5 text-xs text-slate-500">
              The link works once and expires on {new Date(invite.expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.
            </p>
          </>
        )}
      </div>
    </AuthLayout>
  );
}
