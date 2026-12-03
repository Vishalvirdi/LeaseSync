import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getSettings, saveReminders } from '../api.js';
import { useTenancy } from '../tenancy.jsx';
import PageLoader from '../components/PageLoader.jsx';
import ForwardCard from '../components/ForwardCard.jsx';
import { buttonClass } from '../components/Field.jsx';
import { ArrowRightIcon, CalendarIcon, LockIcon, PencilIcon } from '../components/icons.jsx';

// Stage 10: Settings. Reminder emails now; flatmates (Stage 11) and privacy
// (Stage 12) show as "Coming soon", with no made-up data.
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

      <section aria-label="Flatmates" className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <PencilIcon className="h-5 w-5 text-teal-700" /> Flatmates and tenancy access
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Coming soon</span>
        </h2>
        <p className="mt-1 text-sm text-slate-600">Invite flatmates to share your tenancy&apos;s dates and documents.</p>
      </section>

      <section aria-label="Privacy" className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <LockIcon className="h-5 w-5 text-teal-700" /> Privacy and your data
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Coming soon</span>
        </h2>
        <p className="mt-1 text-sm text-slate-600">Download your data or delete your account.</p>
      </section>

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
