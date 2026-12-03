import { useCallback, useEffect, useId, useState } from 'react';
import { Link } from 'react-router';
import { addKeyDate, createFeedLink, deleteKeyDate, getCalendar } from '../api.js';
import { useTenancy } from '../tenancy.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { buttonClass, inputClass } from '../components/Field.jsx';
import { ArrowRightIcon, CalendarIcon, CheckCircleIcon, ShieldIcon } from '../components/icons.jsx';
import { ADDABLE_KINDS, FILTERS, KINDS, longDate, money, weekday } from '../keyDates.js';

const SHELTER = 'https://england.shelter.org.uk/housing_advice';
const CITIZENS_ADVICE = 'https://www.citizensadvice.org.uk/housing/';
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// ---- Grid layout helpers (display only; rent dates come from the server rules) ----
const iso = (d) => d.toISOString().slice(0, 10);
const utc = (y, m, d) => new Date(Date.UTC(y, m, d));
const addDays = (d, n) => utc(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + n);
const mondayIndex = (d) => (d.getUTCDay() + 6) % 7; // Mon = 0 … Sun = 6
const todayIso = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());

// The weeks shown for a month: from the Monday on/before the 1st to the
// Sunday on/after the last day.
function monthGrid(year, month) {
  const first = utc(year, month, 1);
  const last = utc(year, month + 1, 0);
  const start = addDays(first, -mondayIndex(first));
  const end = addDays(last, 6 - mondayIndex(last));
  const days = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(iso(d));
  return { from: iso(start), to: iso(end), days };
}

const monthLabel = (y, m) =>
  utc(y, m, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export default function Calendar() {
  const today = todayIso();
  const [ym, setYm] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }));
  const [view, setView] = useState('month'); // month | list
  const [filter, setFilter] = useState('all');
  const { tenancies, current } = useTenancy();
  // undefined = still loading, null = no tenancy yet
  const tenancy = tenancies === null ? undefined : current;
  const [data, setData] = useState(null);
  const [state, setState] = useState('loading'); // loading | ready | failed

  const grid = monthGrid(ym.y, ym.m);
  const monthPrefix = `${ym.y}-${String(ym.m + 1).padStart(2, '0')}`;

  const load = useCallback(() => {
    if (!tenancy) return;
    setState('loading');
    let current = true;
    getCalendar(tenancy.id, grid.from, grid.to)
      .then((d) => {
        if (!current) return; // a newer month was requested meanwhile
        setData(d);
        setState('ready');
      })
      .catch(() => current && setState('failed'));
    return () => {
      current = false;
    };
  }, [tenancy, grid.from, grid.to]);

  useEffect(load, [load]);

  // After a key date is added: show its month, reloaded. Resolves once the
  // calendar shows it, so the "Adding…" button waits for that.
  async function onAdded(date) {
    const y = Number(date.slice(0, 4));
    const m = Number(date.slice(5, 7)) - 1;
    if (y !== ym.y || m !== ym.m) {
      setYm({ y, m }); // the effect above loads that month
      return;
    }
    setState('loading');
    try {
      setData(await getCalendar(tenancy.id, grid.from, grid.to));
      setState('ready');
    } catch {
      setState('failed');
    }
  }

  const move = (delta) =>
    setYm(({ y, m }) => {
      const d = utc(y, m + delta, 1);
      return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
    });
  const goToday = () => setYm({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 });

  if (tenancy === null) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200/70">
        <h1 className="text-2xl font-bold text-slate-900">Tenancy calendar</h1>
        <p className="mt-2 text-slate-600">Add your tenancy first, and your rent days appear here.</p>
        <Link to="/tenancy" className={`${buttonClass} mt-5 inline-flex items-center gap-2`}>
          Add your tenancy <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  const events = (data?.events ?? []).filter(
    (e) => filter === 'all' || (KINDS[e.kind] ?? KINDS.OTHER).filter === filter
  );
  const byDay = Object.groupBy ? Object.groupBy(events, (e) => e.date) : groupBy(events);
  const inMonth = events.filter((e) => e.date.startsWith(monthPrefix));
  const rentTotal = (data?.events ?? [])
    .filter((e) => e.kind === 'RENT_DUE' && e.date.startsWith(monthPrefix))
    .reduce((sum, e) => sum + e.amountPence, 0);
  const keyDateCount = (data?.events ?? []).filter(
    (e) => e.kind !== 'RENT_DUE' && e.date.startsWith(monthPrefix)
  ).length;

  async function onDelete(id) {
    try {
      await deleteKeyDate(tenancy.id, id);
      load();
    } catch {
      setState('failed');
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* ---- Title + month controls ---- */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">
            {tenancy ? `${tenancy.nickname} · ${tenancy.postcode}` : ' '}
          </p>
          <h1 className="mt-1 text-3xl font-bold text-slate-900">Tenancy calendar</h1>
          <p className="mt-1 text-slate-600">Every rent day and key date for your tenancy in one clear view.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
            <button onClick={() => move(-1)} className="px-3 py-2 text-slate-600 hover:text-slate-900" aria-label="Previous month">‹</button>
            <span className="min-w-36 text-center font-semibold text-slate-900" aria-live="polite">{monthLabel(ym.y, ym.m)}</span>
            <button onClick={() => move(1)} className="px-3 py-2 text-slate-600 hover:text-slate-900" aria-label="Next month">›</button>
          </div>
          <button onClick={goToday} className="rounded-xl px-3 py-2 text-sm font-semibold text-teal-700 hover:bg-teal-50">
            Today
          </button>
          <div className="flex rounded-xl bg-slate-100 p-1 text-sm" role="group" aria-label="View">
            {['month', 'list'].map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                aria-pressed={view === v}
                className={`rounded-lg px-3 py-1 capitalize ${view === v ? 'bg-white font-semibold text-slate-900 shadow-sm' : 'text-slate-600'}`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ---- Filter chips ---- */}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter dates">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            aria-pressed={filter === f.id}
            className={`rounded-full px-3 py-1 text-sm ring-1 ${
              filter === f.id ? 'bg-teal-700 text-white ring-teal-700' : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_21rem]">
        {/* ---- Month grid / list ---- */}
        <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              {monthLabel(ym.y, ym.m)}
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                {inMonth.length} {inMonth.length === 1 ? 'date' : 'dates'}
              </span>
            </h2>
            <span className="flex items-center gap-1.5 text-xs text-slate-500">
              <ShieldIcon className="h-4 w-4" /> Rules: England, from 1 May 2026
            </span>
          </div>

          {state === 'failed' ? (
            <div role="alert" className="space-y-3 py-10 text-center">
              <p className="text-red-700">Couldn't load your calendar.</p>
              <button onClick={load} className={buttonClass}>Try again</button>
            </div>
          ) : view === 'month' ? (
            <MonthGrid days={grid.days} byDay={byDay} monthPrefix={monthPrefix} today={today} loading={state === 'loading'} />
          ) : (
            <ListView events={inMonth} onDelete={onDelete} loading={state === 'loading'} />
          )}

          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 border-t border-slate-100 pt-3 text-sm text-slate-600">
            <span className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-teal-600" /> Rent this month: <strong className="text-slate-900">{money(rentTotal)}</strong>
            </span>
            <span className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-sky-500" /> Key dates: <strong className="text-slate-900">{keyDateCount}</strong>
            </span>
          </div>
        </section>

        {/* ---- Right column ---- */}
        <aside className="space-y-5">
          {tenancy && <AddKeyDate tenancyId={tenancy.id} onAdded={onAdded} />}
          {tenancy && <FeedLink tenancyId={tenancy.id} hasLink={data?.hasFeedLink} />}
        </aside>
      </div>

      <p className="rounded-2xl bg-white/70 px-5 py-4 text-center text-xs text-slate-500 ring-1 ring-slate-200/70">
        LeaseSync explains your agreement; it isn't legal advice. Get help from{' '}
        <a href={SHELTER} target="_blank" rel="noreferrer" className="font-medium text-teal-700 underline">Shelter</a>{' '}
        or{' '}
        <a href={CITIZENS_ADVICE} target="_blank" rel="noreferrer" className="font-medium text-teal-700 underline">Citizens Advice</a>.
      </p>
    </div>
  );
}

function groupBy(events) {
  const out = {};
  for (const e of events) (out[e.date] ??= []).push(e);
  return out;
}

// A centred spinner over the calendar while it (re)loads.
function Updating() {
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center" data-testid="calendar-updating">
      <span className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-md ring-1 ring-slate-200">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-teal-600 border-t-transparent" aria-hidden="true" />
        Updating calendar…
      </span>
    </div>
  );
}

function MonthGrid({ days, byDay, monthPrefix, today, loading }) {
  return (
    <div className="relative" aria-busy={loading}>
      {loading && <Updating />}
      <div className={loading ? 'opacity-50' : ''}>
      <div className="grid grid-cols-7 rounded-t-lg bg-slate-100 text-center text-xs font-semibold text-slate-600">
        {DAY_NAMES.map((d) => (
          <div key={d} className="py-2">{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 border-l border-t border-slate-100" role="grid" aria-label="Month">
        {days.map((day) => {
          const inMonth = day.startsWith(monthPrefix);
          const isToday = day === today;
          const items = byDay[day] ?? [];
          return (
            <div
              key={day}
              role="gridcell"
              aria-label={`${weekday(day)} ${longDate(day)}${items.length ? `, ${items.length} dates` : ''}`}
              data-date={day}
              className={`min-h-24 border-b border-r border-slate-100 p-1.5 ${inMonth ? 'bg-white' : 'bg-slate-50/80'}`}
            >
              <span
                className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs ${
                  isToday ? 'bg-teal-700 font-bold text-white' : inMonth ? 'font-medium text-slate-800' : 'text-slate-400'
                }`}
              >
                {Number(day.slice(8))}
              </span>
              <div className="mt-1 space-y-1">
                {items.map((e) => (
                  <p
                    key={e.id}
                    title={`${e.title} · ${longDate(e.date)}`}
                    className={`truncate rounded-md px-1.5 py-0.5 text-[11px] font-medium leading-4 ${(KINDS[e.kind] ?? KINDS.OTHER).chip}`}
                  >
                    {e.title}
                  </p>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      </div>
    </div>
  );
}

function ListView({ events, onDelete, loading }) {
  if (!loading && events.length === 0) {
    return <p className="py-10 text-center text-slate-500">Nothing this month.</p>;
  }
  return (
    <div className="relative">
    {loading && <Updating />}
    <ul className={`divide-y divide-slate-100 ${loading ? 'opacity-50' : ''}`} aria-busy={loading}>
      {events.map((e) => {
        const kind = KINDS[e.kind] ?? KINDS.OTHER;
        return (
          <li key={e.id} className="flex items-center gap-4 py-3">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${kind.dot}`} />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-slate-900">{e.title}</p>
              <p className="text-sm text-slate-500">
                {weekday(e.date)} {longDate(e.date)} · {kind.label}
                {e.source === 'RULE' && e.kind === 'RENT_DUE' ? ' · repeats' : ''}
                {e.source === 'RULE' && e.kind !== 'RENT_DUE' ? ' · worked out for you' : ''}
              </p>
              {e.note && <p className="mt-0.5 text-xs text-slate-500">{e.note}</p>}
            </div>
            {e.source === 'MANUAL' && (
              <button
                onClick={() => onDelete(e.id)}
                className="rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-red-50 hover:text-red-700"
                aria-label={`Delete ${e.title}`}
              >
                Delete
              </button>
            )}
          </li>
        );
      })}
    </ul>
    </div>
  );
}

function AddKeyDate({ tenancyId, onAdded }) {
  const id = useId();
  const [form, setForm] = useState({ kind: 'INSPECTION', date: '', title: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage(null);
    try {
      await addKeyDate(tenancyId, form);
      // Keep "Adding…" until the calendar shows the new date.
      await onAdded(form.date);
      setForm({ ...form, date: '', title: '' });
      setMessage('Added');
    } catch (err) {
      setErrors(err.fields || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
      <h2 className="flex items-center gap-2 font-semibold text-slate-900">
        <CalendarIcon className="h-5 w-5 text-teal-700" /> Add a key date
      </h2>
      <p className="text-sm text-slate-600">An inspection, gas safety visit or deadline. Rent days are added for you.</p>
      <fieldset disabled={busy} className="space-y-3">
        <label className="block space-y-1">
          <span className="text-sm font-medium text-slate-700">Type</span>
          <select className={inputClass} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            {ADDABLE_KINDS.map((k) => (
              <option key={k} value={k}>{KINDS[k].label}</option>
            ))}
          </select>
        </label>
        <label className="block space-y-1" htmlFor={`${id}-date`}>
          <span className="text-sm font-medium text-slate-700">Date</span>
          <input id={`${id}-date`} type="date" required className={inputClass}
            value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          {errors.date && <span className="block text-sm text-red-700">{errors.date[0]}</span>}
        </label>
        <label className="block space-y-1" htmlFor={`${id}-title`}>
          <span className="text-sm font-medium text-slate-700">Title</span>
          <input id={`${id}-title`} required maxLength={80} placeholder="e.g. Agent inspection, 10am"
            className={inputClass} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          {errors.title && <span className="block text-sm text-red-700">{errors.title[0]}</span>}
        </label>
      </fieldset>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className={`${buttonClass} inline-flex items-center gap-2`}>
          {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" aria-hidden="true" />}
          {busy ? 'Adding…' : 'Add date'}
        </button>
        {message && (
          <p role="status" className={message === 'Added' ? 'text-sm text-teal-700' : 'text-sm text-red-700'}>{message}</p>
        )}
      </div>
    </form>
  );
}

function FeedLink({ tenancyId, hasLink }) {
  const [url, setUrl] = useState(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // Replacing a link breaks the old one, so ask first (in a dialog).
  function onMakeLinkClick() {
    if (hasLink || url) setConfirming(true);
    else makeLink();
  }

  async function makeLink() {
    setConfirming(false);
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      setUrl((await createFeedLink(tenancyId)).url);
    } catch {
      setError("Couldn't make a link. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const active = Boolean(url || hasLink);

  return (
    <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
      <div className="flex gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
          <CalendarIcon className="h-5 w-5" />
        </span>
        <div>
          <h2 className="font-semibold text-slate-900">Sync with your own calendar</h2>
          <p className="text-sm text-slate-600">Subscribe once and your rent days and key dates appear in Google Calendar, Apple Calendar or Outlook.</p>
        </div>
      </div>

      <div className="space-y-2 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
        <p className="text-xs font-semibold text-slate-700">Private subscription link</p>
        {url ? (
          <>
            <p className="break-all rounded-lg bg-white px-2 py-1.5 font-mono text-xs text-slate-800 ring-1 ring-slate-200" data-testid="feed-url">{url}</p>
            <div className="flex items-center gap-3">
              <button onClick={copy} className="text-sm font-semibold text-teal-700 hover:underline">
                {copied ? 'Copied' : 'Copy link'}
              </button>
              <span className="text-xs text-slate-500">Shown once. Keep it private.</span>
            </div>
          </>
        ) : (
          <p className="text-sm text-slate-600">
            {hasLink
              ? 'You have an active link. For your privacy we only show it once; make a new one if you need it again.'
              : 'No link yet.'}
          </p>
        )}
        <button onClick={onMakeLinkClick} disabled={busy} className="text-sm font-semibold text-teal-700 hover:underline disabled:opacity-60">
          {active ? 'Make a new link (old one stops working)' : 'Create my private link'}
        </button>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </div>

      <div className="space-y-2 text-sm text-slate-600">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">How to add it</p>
        <p className="flex gap-2"><CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
          <span><strong className="text-slate-800">Google Calendar</strong> (on a computer): Other calendars <strong>+</strong> → From URL → paste the link.</span></p>
        <p className="flex gap-2"><CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
          <span><strong className="text-slate-800">Apple Calendar</strong>: File → New Calendar Subscription → paste the link.</span></p>
        <p className="text-xs text-slate-500">Calendar apps can only reach the live site, not a copy running on your computer.</p>
      </div>

      <ConfirmDialog
        open={confirming}
        tone="primary"
        title="Make a new calendar link?"
        message="Your old link will stop working straight away. Any calendar app using it will need the new link."
        confirmLabel="Make new link"
        onConfirm={makeLink}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
