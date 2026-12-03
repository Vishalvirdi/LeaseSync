import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import {
  cancelInvite, createInvite, deleteAccount, downloadMyData, getHousehold, getSettings, leaveHousehold, removeMember,
  saveReminders, switchHousehold,
} from '../api.js';
import { useAuth } from '../auth.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { useTenancy } from '../tenancy.jsx';
import PageLoader from '../components/PageLoader.jsx';
import ForwardCard from '../components/ForwardCard.jsx';
import { buttonClass, inputClass } from '../components/Field.jsx';
import { ArrowRightIcon, CalendarIcon, LockIcon, PencilIcon } from '../components/icons.jsx';

// Settings: reminder emails (Stage 10), flatmates (Stage 11), privacy:
// download my data and delete account (Stage 12).
const REMINDERS = [
  { key: 'sevenDays', label: '7 days before', hint: 'Rent days and key dates, a week ahead.' },
  { key: 'oneDay', label: '1 day before', hint: 'A last reminder the day before.' },
  { key: 'rentDay', label: 'On rent day', hint: 'The morning rent is due (optional).' },
];

export default function Settings() {
  const { tenancy } = useTenancy();
  const [settings, setSettings] = useState(null);
  const [failed, setFailed] = useState(false);

  function load() {
    setFailed(false);
    getSettings().then(setSettings).catch(() => setFailed(true));
  }
  useEffect(load, []);

  if (failed) {
    return (
      <div className="rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200/70">
        <p className="text-slate-700">Couldn&apos;t load your settings.</p>
        <button onClick={load} className={`${buttonClass} mt-3`}>Try again</button>
      </div>
    );
  }
  if (!settings) return <PageLoader label="Loading your settings" />;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Settings</h1>
        <p className="mt-1 text-slate-600">Your reminder emails, forwarding address and calendar link.</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <RemindersCard settings={settings} onSaved={(reminders) => setSettings((s) => ({ ...s, reminders }))} />
        <div className="space-y-6">
          {tenancy && <ForwardCard key={tenancy.id} tenancyId={tenancy.id} />}
          <section aria-label="Calendar link" className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <CalendarIcon className="h-5 w-5 text-teal-700" /> Calendar sync link
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Add your rent days and key dates to Google Calendar, Apple Calendar or Outlook with a private link.
            </p>
            <Link to="/calendar" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-teal-700 hover:underline">
              Get the link on the Calendar page <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </section>
        </div>
      </div>

      <FlatmatesCard />

      <PrivacyCard />

      <p className="text-center text-xs text-slate-500">
        LeaseSync gives general information, not legal advice. Get help from{' '}
        <a href="https://england.shelter.org.uk/housing_advice/private_renting" target="_blank" rel="noreferrer" className="underline">Shelter</a>.
      </p>
    </div>
  );
}

function RemindersCard({ settings, onSaved }) {
  const [saving, setSaving] = useState(null); // the key being saved
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);

  async function toggle(key) {
    setSaving(key);
    setSaved(false);
    setError(null);
    try {
      const { reminders } = await saveReminders({ ...settings.reminders, [key]: !settings.reminders[key] });
      onSaved(reminders);
      setSaved(true);
    } catch (err) {
      setError(err.message || "Couldn't save. Try again.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <section aria-label="Reminder emails" className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
      <h2 className="font-semibold text-slate-900">Rent and key date reminders</h2>
      <p className="mt-1 text-sm text-slate-600">We email you before rent days and the key dates on your calendar.</p>
      <ul className="mt-4 divide-y divide-slate-100">
        {REMINDERS.map(({ key, label, hint }) => {
          const on = settings.reminders[key];
          return (
            <li key={key} className="flex items-center justify-between gap-4 py-3">
              <div>
                <p className="text-sm font-medium text-slate-900">{label}</p>
                <p className="text-xs text-slate-500">{hint}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={label}
                disabled={saving !== null}
                onClick={() => toggle(key)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:opacity-60 ${on ? 'bg-teal-700' : 'bg-slate-300'}`}
              >
                <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${on ? 'translate-x-5' : 'translate-x-0.5'}`} />
                {saving === key && (
                  <span className="absolute -left-6 h-4 w-4 animate-spin rounded-full border-2 border-teal-700 border-t-transparent" aria-hidden="true" />
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-slate-500" aria-live="polite">
        {error ? <span className="text-red-700">{error}</span> : saving ? 'Saving…' : saved ? 'Saved' : null}
      </p>
      <p className="mt-2 text-xs text-slate-500">
        Sent to <span className="font-medium text-slate-700">{settings.email}</span>, by email only.
        {!settings.mailOn && " Emails aren't switched on on this server yet."}
      </p>
    </section>
  );
}

const shortDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

// Stage 11: who shares this household. The owner invites and removes
// flatmates; a member can leave. Anyone in several households can switch.
function FlatmatesCard() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [link, setLink] = useState(null); // the new invite link, shown once
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [confirm, setConfirm] = useState(null); // { kind: 'remove', member } | { kind: 'leave' }
  const [confirmError, setConfirmError] = useState(null);

  function load() {
    setFailed(false);
    return getHousehold().then(setData).catch(() => setFailed(true));
  }
  useEffect(() => { load(); }, []);

  async function invite() {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      setLink((await createInvite()).url);
      await load();
    } catch (err) {
      setError(err.message || "Couldn't make an invite link. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  async function cancel(id) {
    setError(null);
    try {
      await cancelInvite(id);
      await load();
    } catch (err) {
      setError(err.message || "Couldn't cancel it. Try again.");
    }
  }

  async function onConfirm() {
    setBusy(true);
    setConfirmError(null);
    try {
      if (confirm.kind === 'remove') {
        await removeMember(confirm.member.id);
        setConfirm(null);
        await load();
      } else {
        await leaveHousehold();
        window.location.assign('/'); // back to your own household
        return;
      }
    } catch (err) {
      setConfirmError(err.message || 'Something went wrong. Try again.');
    }
    setBusy(false);
  }

  async function onSwitch(e) {
    setError(null);
    try {
      await switchHousehold(e.target.value);
      window.location.assign('/');
    } catch (err) {
      setError(err.message || "Couldn't switch. Try again.");
    }
  }

  const isOwner = data?.role === 'OWNER';

  return (
    <section aria-label="Flatmates" className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            <PencilIcon className="h-5 w-5 text-teal-700" /> Flatmates and tenancy access
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Joint tenants share {data ? <strong>{data.name}</strong> : 'this household'}: its tenancies, terms, dates and Ask.
          </p>
        </div>
        {isOwner && (
          <button onClick={invite} disabled={busy} className={`${buttonClass} inline-flex items-center gap-2`}>
            {busy && !confirm && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" aria-hidden="true" />}
            Invite a flatmate
          </button>
        )}
      </div>

      {failed && (
        <p className="mt-3 text-sm text-slate-700">
          Couldn&apos;t load your household. <button onClick={load} className="font-semibold text-teal-700 hover:underline">Try again</button>
        </p>
      )}
      {!data && !failed && <p className="mt-3 text-sm text-slate-500">Loading…</p>}

      {link && (
        <div className="mt-4 space-y-2 rounded-xl bg-teal-50 p-3 ring-1 ring-teal-100">
          <p className="text-xs font-semibold text-teal-900">Send this link to your flatmate</p>
          <p data-testid="invite-url" className="break-all rounded-lg bg-white px-2 py-1.5 font-mono text-xs text-slate-800 ring-1 ring-slate-200">{link}</p>
          <div className="flex items-center gap-3">
            <button onClick={copy} className="text-sm font-semibold text-teal-700 hover:underline">{copied ? 'Copied' : 'Copy link'}</button>
            <span className="text-xs text-slate-600">Shown once. Works once, for 7 days.</span>
          </div>
        </div>
      )}

      {data && (
        <>
          <ul className="mt-4 divide-y divide-slate-100" aria-label="Members">
            {data.members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-teal-700 text-sm font-semibold text-white" aria-hidden="true">
                  {(m.name || m.email)[0].toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900">{m.name || m.email}{m.you && ' (you)'}</p>
                  <p className="truncate text-xs text-slate-500">{m.email}</p>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${m.role === 'OWNER' ? 'bg-teal-50 text-teal-800' : 'bg-slate-100 text-slate-700'}`}>
                  {m.role === 'OWNER' ? 'Owner' : 'Member'}
                </span>
                <span className="text-xs text-slate-500">Joined {shortDate(m.joinedAt)}</span>
                {isOwner && !m.you && (
                  <button onClick={() => { setConfirmError(null); setConfirm({ kind: 'remove', member: m }); }}
                    aria-label={`Remove ${m.name || m.email}`}
                    className="rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-red-50 hover:text-red-700">
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>

          {isOwner && data.invites.length > 0 && (
            <ul className="mt-2 space-y-1" aria-label="Open invites">
              {data.invites.map((i) => (
                <li key={i.id} className="flex items-center gap-3 text-xs text-slate-600">
                  Invite link, unused, expires {shortDate(i.expiresAt)}
                  <button onClick={() => cancel(i.id)} className="font-semibold text-slate-500 hover:text-red-700">Cancel</button>
                </li>
              ))}
            </ul>
          )}

          {!isOwner && (
            <button onClick={() => { setConfirmError(null); setConfirm({ kind: 'leave' }); }}
              className="mt-3 text-sm font-medium text-red-700 hover:underline">
              Leave this household
            </button>
          )}

          {data.households.length > 1 && (
            <label className="mt-4 flex flex-wrap items-center gap-2 text-sm text-slate-700">
              Household you&apos;re viewing
              <select value={data.households.find((h) => h.current)?.id} onChange={onSwitch}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm">
                {data.households.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
              </select>
            </label>
          )}

          <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
            In a joint tenancy, everyone named on the agreement usually shares responsibility for the whole rent.{' '}
            <a href="https://england.shelter.org.uk/housing_advice/private_renting" target="_blank" rel="noreferrer" className="underline">Shelter explains more</a>.
          </p>
        </>
      )}
      {error && <p className="mt-3 text-sm text-red-700" role="alert">{error}</p>}

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.kind === 'leave' ? 'Leave this household?' : `Remove ${confirm?.member?.name || 'this flatmate'}?`}
        message={confirm?.kind === 'leave'
          ? "You'll stop seeing its tenancy. You can join again with a new invite."
          : "They'll stop seeing this household's tenancies straight away. Nothing they added is deleted."}
        confirmLabel={confirm?.kind === 'leave' ? 'Leave' : 'Remove'}
        busy={busy && Boolean(confirm)}
        error={confirmError}
        onConfirm={onConfirm}
        onCancel={() => setConfirm(null)}
      />
    </section>
  );
}

// Stage 12: download everything, or delete the account (password asked again).
function PrivacyCard() {
  const { setUser } = useAuth();
  const [downloading, setDownloading] = useState(null); // 'pdf' | 'json' | null
  const [downloadError, setDownloadError] = useState(null);
  const [deleting, setDeleting] = useState(false); // the delete form is open
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function download(format) {
    setDownloading(format);
    setDownloadError(null);
    try {
      await downloadMyData(format);
    } catch (err) {
      setDownloadError(err.message || "Couldn't download your data. Try again.");
    } finally {
      setDownloading(null);
    }
  }

  async function onDelete(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(password);
      setUser(null); // logged out: the app goes to the login page
    } catch (err) {
      setError(err.message || "Couldn't delete your account. Try again.");
      setBusy(false);
    }
  }

  return (
    <section aria-label="Privacy" className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
      <h2 className="flex items-center gap-2 font-semibold text-slate-900">
        <LockIcon className="h-5 w-5 text-teal-700" /> Privacy and your data
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        What we keep, for how long, and why: <Link to="/privacy" className="font-medium text-teal-700 hover:underline">read the privacy page</Link>.
      </p>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
        <div>
          <p className="text-sm font-medium text-slate-900">Download my data</p>
          <p className="text-xs text-slate-500">
            A PDF of your account, tenancies, dates, checks, documents&apos; text and terms.{' '}
            <button onClick={() => download('json')} disabled={Boolean(downloading)}
              className="font-medium text-teal-700 hover:underline disabled:opacity-60">
              {downloading === 'json' ? 'Preparing JSON…' : 'Also as JSON'}
            </button>{' '}
            (machine-readable).
          </p>
        </div>
        <button onClick={() => download('pdf')} disabled={Boolean(downloading)}
          className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-slate-800 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-60">
          {downloading === 'pdf' && <span className="h-4 w-4 animate-spin rounded-full border-2 border-teal-700 border-t-transparent" aria-hidden="true" />}
          {downloading === 'pdf' ? 'Preparing PDF…' : 'Download my data (PDF)'}
        </button>
        {downloadError && <p className="w-full text-sm text-red-700" role="alert">{downloadError}</p>}
      </div>

      <div className="mt-4 rounded-xl bg-red-50 p-4 ring-1 ring-red-100">
        <p className="text-sm font-semibold text-red-800">Delete account</p>
        <p className="mt-1 text-xs text-red-900/80">
          Deletes your account and everything in households you own: tenancies, documents, terms, dates, checks and invites.
          Flatmates you invited lose access too. In households you joined, only you leave. This can&apos;t be undone.
        </p>
        {!deleting ? (
          <button onClick={() => { setDeleting(true); setError(null); setPassword(''); }}
            className="mt-3 rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-100">
            Delete account
          </button>
        ) : (
          <form onSubmit={onDelete} className="mt-3 flex flex-wrap items-end gap-3">
            <label className="text-sm text-slate-800">
              Your password, to confirm
              <input type="password" autoComplete="current-password" required value={password}
                onChange={(e) => setPassword(e.target.value)} disabled={busy}
                className={`${inputClass} mt-1 block w-64 max-w-full`} />
            </label>
            <button type="submit" disabled={busy || !password}
              className="inline-flex items-center gap-2 rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60">
              {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" aria-hidden="true" />}
              {busy ? 'Deleting…' : 'Delete everything'}
            </button>
            <button type="button" onClick={() => setDeleting(false)} disabled={busy} className="text-sm text-slate-600 hover:text-slate-900">
              Cancel
            </button>
            {error && <p className="w-full text-sm text-red-700" role="alert">{error}</p>}
          </form>
        )}
      </div>
    </section>
  );
}
