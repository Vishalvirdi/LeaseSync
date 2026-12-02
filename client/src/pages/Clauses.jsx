import { useCallback, useEffect, useId, useState } from 'react';
import { Link } from 'react-router';
import { addKeyDate, checkRentIncrease, getChecks, getMoveOut } from '../api.js';
import { buttonClass, inputClass } from '../components/Field.jsx';
import { ArrowRightIcon, CalendarIcon, CheckCircleIcon, DoorIcon, PoundIcon, ShieldIcon } from '../components/icons.jsx';
import PageLoader from '../components/PageLoader.jsx';
import { longDate } from '../keyDates.js';
import { useTenancy } from '../tenancy.jsx';

const SHELTER = 'https://england.shelter.org.uk/housing_advice';
const CITIZENS_ADVICE = 'https://www.citizensadvice.org.uk/housing/';
const RULES = 'Rules: England, from 1 May 2026';

const todayUK = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());

export default function Clauses() {
  const { tenancies, current: tenancy } = useTenancy();
  const [data, setData] = useState(null);
  const [state, setState] = useState('loading');

  const load = useCallback(() => {
    if (!tenancy) return undefined;
    let latest = true;
    setState('loading');
    getChecks(tenancy.id)
      .then((d) => {
        if (!latest) return;
        setData(d);
        setState('ready');
      })
      .catch(() => latest && setState('failed'));
    return () => { latest = false; };
  }, [tenancy]);
  useEffect(load, [load]);

  if (tenancies === null) return <PageLoader label="Loading your checks" />;
  if (!tenancy) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200/70">
        <h1 className="text-2xl font-bold text-slate-900">Clause checks</h1>
        <p className="mt-2 text-slate-600">Add your tenancy first.</p>
        <Link to="/tenancy" className={`${buttonClass} mt-5 inline-flex items-center gap-2`}>
          Add your tenancy <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </div>
    );
  }
  if (state === 'loading' || !data) return <PageLoader label="Loading your checks" />;
  if (state === 'failed') {
    return (
      <div role="alert" className="space-y-3">
        <p className="text-red-700">Couldn't load your checks.</p>
        <button onClick={load} className={buttonClass}>Try again</button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* ---- Header ---- */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-teal-700">
            <ShieldIcon className="h-4 w-4" /> {tenancy.nickname} · checked with plain rules, not AI
          </p>
          <h1 className="mt-1 text-3xl font-bold text-slate-900">Clause checks & key dates</h1>
          <p className="mt-1 max-w-2xl text-slate-600">
            We compare the terms you confirmed with the rules for private renters in England, and work out your key dates.
          </p>
        </div>
        <div className="flex gap-2">
          <Stat value={data.flags.length} label={data.flags.length === 1 ? 'may not apply' : 'may not apply'} tone={data.flags.length ? 'amber' : 'teal'} />
          <Stat value={data.ruleDates.length} label="dates worked out" tone="teal" />
        </div>
      </div>

      <span className="inline-flex items-center gap-2 rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800 ring-1 ring-teal-100">
        <ShieldIcon className="h-4 w-4" /> {data.rules}
      </span>

      {/* ---- Clause flags ---- */}
      <section className="space-y-3" aria-labelledby="flags-heading">
        <h2 id="flags-heading" className="text-lg font-semibold text-slate-900">Clauses that may no longer apply</h2>

        {data.terms.confirmed === 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-5 py-4 text-sm text-slate-700 shadow-sm ring-1 ring-slate-200/70">
            <span className="flex-1">
              {data.terms.pending > 0
                ? `Confirm the terms read from your agreement (${data.terms.pending} waiting) and we'll check its clauses.`
                : 'Upload your agreement and confirm its terms, and we\'ll check its clauses here.'}
            </span>
            <Link to={data.terms.pending > 0 ? '/review' : '/documents'} className="font-semibold text-teal-700 hover:underline">
              {data.terms.pending > 0 ? 'Go to Review' : 'Upload agreement'} →
            </Link>
          </div>
        )}

        {data.terms.confirmed > 0 && data.flags.length === 0 && (
          <div className="flex items-center gap-3 rounded-2xl bg-teal-50 px-5 py-4 text-teal-900 ring-1 ring-teal-100">
            <CheckCircleIcon className="h-5 w-5" />
            No outdated clauses found in the terms you confirmed.
          </div>
        )}

        {data.flags.map((f) => (
          <article key={f.id} aria-label={f.title} className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-amber-200">
            <div className="flex items-start gap-3 border-b border-amber-100 bg-amber-50/70 px-5 py-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-100 font-bold text-amber-700" aria-hidden="true">!</span>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">May no longer apply</p>
                <h3 className="font-semibold text-slate-900">{f.title}</h3>
              </div>
            </div>
            <div className="space-y-4 px-5 py-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">From your agreement · page {f.page}</p>
                <blockquote className="mt-1 border-l-2 border-amber-300 pl-3 font-serif italic text-slate-700">“{f.quote}”</blockquote>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">What this means</p>
                <p className="mt-1 text-slate-700">{f.explanation}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3 text-sm">
              <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200">{data.rules}</span>
              <a href={f.source.url} target="_blank" rel="noreferrer" className="font-semibold text-teal-700 hover:underline">
                Read Shelter's guidance →
              </a>
            </div>
          </article>
        ))}
      </section>

      {/* ---- Letters that may not follow the rules (Stage 9) ---- */}
      {data.letterFlags.length > 0 && (
        <section className="space-y-3" aria-labelledby="letter-flags-heading">
          <h2 id="letter-flags-heading" className="text-lg font-semibold text-slate-900">Letters that may not follow the rules</h2>
          {data.letterFlags.map((f) => (
            <article key={f.id} aria-label={f.title} className="rounded-2xl bg-white px-5 py-4 shadow-sm ring-1 ring-amber-200">
              <h3 className="font-semibold text-slate-900">{f.title}</h3>
              <blockquote className="mt-2 border-l-2 border-amber-300 pl-3 font-serif text-sm italic text-slate-700">“{f.quote}”</blockquote>
              <p className="mt-2 text-sm text-slate-700">{f.explanation}</p>
              <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
                <Link to={`/review?doc=${f.documentId}`} className="font-semibold text-teal-700 hover:underline">Open the letter →</Link>
                <a href={f.source.url} target="_blank" rel="noreferrer" className="font-semibold text-teal-700 hover:underline">
                  Read Shelter's guidance →
                </a>
              </div>
            </article>
          ))}
        </section>
      )}

      {/* ---- Dates worked out by the rules ---- */}
      <section className="space-y-3" aria-labelledby="dates-heading">
        <h2 id="dates-heading" className="text-lg font-semibold text-slate-900">Key dates worked out for you</h2>
        <ul className="grid gap-3 md:grid-cols-2">
          {data.ruleDates.map((d) => (
            <li key={d.id} aria-label={d.title} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                  {d.kind === 'GAS_SAFETY' ? <ShieldIcon className="h-5 w-5" /> : <PoundIcon className="h-5 w-5" />}
                </span>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{d.title}</p>
                  <p className="text-xl font-bold text-slate-900" data-testid="rule-date">{longDate(d.date)}</p>
                </div>
              </div>
              <p className="mt-3 text-sm text-slate-600">{d.note}</p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-500">In your calendar · {RULES}</span>
                {d.sourceUrl && (
                  <a href={d.sourceUrl} target="_blank" rel="noreferrer" className="font-semibold text-teal-700 hover:underline">Source →</a>
                )}
              </div>
            </li>
          ))}
          {!data.ruleDates.some((d) => d.kind === 'GAS_SAFETY') && (
            <li className="rounded-2xl border-2 border-dashed border-slate-200 p-5 text-sm text-slate-600">
              <p className="font-medium text-slate-800">Next gas safety check</p>
              <p className="mt-1">Add your last gas safety check in the <Link to="/calendar" className="font-medium text-teal-700 underline">Calendar</Link> (type “Gas safety”), and we'll work out when the next one is due.</p>
            </li>
          )}
        </ul>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <MoveOutPlanner tenancyId={tenancy.id} />
        <RentIncreaseChecker tenancyId={tenancy.id} defaultLast={data.lastRentIncrease ?? data.startDate} hasLast={Boolean(data.lastRentIncrease)} />
      </div>

      <p className="rounded-2xl bg-white/70 px-5 py-4 text-center text-xs text-slate-500 ring-1 ring-slate-200/70">
        {RULES}. LeaseSync explains your agreement; it isn't legal advice. Get help from{' '}
        <a href={SHELTER} target="_blank" rel="noreferrer" className="font-medium text-teal-700 underline">Shelter</a>{' '}
        or{' '}
        <a href={CITIZENS_ADVICE} target="_blank" rel="noreferrer" className="font-medium text-teal-700 underline">Citizens Advice</a>.
      </p>
    </div>
  );
}

function Stat({ value, label, tone }) {
  const tones = { amber: 'bg-amber-50 text-amber-900 ring-amber-200', teal: 'bg-white text-slate-900 ring-slate-200' };
  return (
    <div className={`rounded-xl px-4 py-2 text-center shadow-sm ring-1 ${tones[tone]}`}>
      <p className="text-2xl font-bold leading-tight">{value}</p>
      <p className="text-xs text-slate-500">{label}</p>
    </div>
  );
}

// "To leave on X, give notice by Y" (rules/notice.js on the server).
function MoveOutPlanner({ tenancyId }) {
  const id = useId();
  const [leaveOn, setLeaveOn] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [added, setAdded] = useState(null);

  useEffect(() => {
    setResult(null);
    setError(null);
    setAdded(null);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(leaveOn)) return undefined;
    let latest = true;
    getMoveOut(tenancyId, leaveOn)
      .then((r) => latest && setResult(r))
      .catch((err) => latest && setError(err.fields?.leaveOn?.[0] || err.message));
    return () => { latest = false; };
  }, [tenancyId, leaveOn]);

  async function addReminder() {
    setError(null);
    try {
      await addKeyDate(tenancyId, {
        kind: 'NOTICE_BY',
        date: result.noticeBy,
        title: `Give notice to leave (moving out ${longDate(result.leaveOn)})`,
      });
      setAdded('Added to your calendar.');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section aria-labelledby={`${id}-h`} className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700"><DoorIcon className="h-5 w-5" /></span>
        <div>
          <h2 id={`${id}-h`} className="font-semibold text-slate-900">Move-out planner</h2>
          <p className="text-sm text-slate-500">Pick the day you want to leave; see your notice deadline.</p>
        </div>
      </div>
      <label className="block space-y-1" htmlFor={`${id}-leave`}>
        <span className="text-sm font-medium text-slate-700">I want to leave on</span>
        <input id={`${id}-leave`} type="date" min={todayUK()} className={inputClass}
          value={leaveOn} onChange={(e) => setLeaveOn(e.target.value)} />
      </label>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      {result && (
        <div className={`space-y-3 rounded-2xl p-4 ring-1 ${result.tooLate ? 'bg-amber-50 ring-amber-200' : 'bg-teal-50 ring-teal-200'}`} data-testid="move-out-result">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Notice deadline</p>
          <p className="text-2xl font-bold text-slate-900">Give notice by {longDate(result.noticeBy)}</p>
          <p className="text-sm text-slate-700">{result.explanation}</p>
          <p className={`text-sm font-medium ${result.tooLate ? 'text-amber-800' : 'text-teal-800'}`}>
            {result.tooLate
              ? 'That deadline has passed. Pick a later leaving date, or ask your landlord to agree an earlier one.'
              : result.daysLeft === 0 ? 'That deadline is today.' : `That's ${result.daysLeft} days from today.`}
          </p>
          <ol className="grid grid-cols-3 gap-2 text-center text-xs">
            <li className="rounded-lg bg-white p-2 ring-1 ring-slate-200"><span className="block font-semibold text-slate-900">{longDate(result.noticeBy)}</span>Notice given</li>
            <li className="rounded-lg bg-white p-2 ring-1 ring-slate-200"><span className="block font-semibold text-slate-900">2 months</span>Notice period</li>
            <li className="rounded-lg bg-white p-2 ring-1 ring-slate-200"><span className="block font-semibold text-slate-900">{longDate(result.leaveOn)}</span>You move out</li>
          </ol>
          <div className="flex flex-wrap items-center gap-3">
            {!result.tooLate && (
              <button onClick={addReminder} disabled={Boolean(added)} className={`${buttonClass} inline-flex items-center gap-2`}>
                <CalendarIcon className="h-4 w-4" /> {added ? 'Reminder added' : 'Add reminder to calendar'}
              </button>
            )}
            {added && <span className="text-sm text-teal-800">{added}</span>}
            <a href={result.source.url} target="_blank" rel="noreferrer" className="text-sm font-semibold text-teal-700 hover:underline">Source →</a>
          </div>
          <p className="text-xs text-slate-500">{result.rules}</p>
        </div>
      )}
    </section>
  );
}

// Checks a rent increase notice's dates (rules/rentIncrease.js on the server).
function RentIncreaseChecker({ tenancyId, defaultLast, hasLast }) {
  const id = useId();
  const [form, setForm] = useState({ letterDate: '', newRentFrom: '', lastIncrease: defaultLast });
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  async function onSubmit(e) {
    e.preventDefault();
    setError(null);
    setResult(null);
    try {
      setResult(await checkRentIncrease(tenancyId, {
        letterDate: form.letterDate,
        newRentFrom: form.newRentFrom,
        lastIncrease: form.lastIncrease || null,
      }));
    } catch (err) {
      setError(Object.values(err.fields ?? {})[0]?.[0] || err.message);
    }
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <form onSubmit={onSubmit} aria-labelledby={`${id}-h`} className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700"><PoundIcon className="h-5 w-5" /></span>
        <div>
          <h2 id={`${id}-h`} className="font-semibold text-slate-900">Check a rent increase notice</h2>
          <p className="text-sm text-slate-500">Got a letter saying the rent is going up? Check its dates.</p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="text-sm font-medium text-slate-700">Date of the notice</span>
          <input type="date" required className={inputClass} value={form.letterDate} onChange={set('letterDate')} />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium text-slate-700">New rent starts</span>
          <input type="date" required className={inputClass} value={form.newRentFrom} onChange={set('newRentFrom')} />
        </label>
        <label className="block space-y-1 sm:col-span-2">
          <span className="text-sm font-medium text-slate-700">Last rent increase</span>
          <input type="date" className={inputClass} value={form.lastIncrease} onChange={set('lastIncrease')} />
          <span className="block text-xs text-slate-500">
            {hasLast ? 'From your tenancy details.' : 'No increase recorded, so this is your tenancy start date.'}
          </span>
        </label>
      </div>
      <button type="submit" className={buttonClass}>Check the dates</button>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      {result && (
        <div className={`space-y-2 rounded-2xl p-4 ring-1 ${result.ok ? 'bg-teal-50 ring-teal-200' : 'bg-red-50 ring-red-200'}`} data-testid="rent-check-result">
          <p className={`font-semibold ${result.ok ? 'text-teal-900' : 'text-red-800'}`}>
            {result.ok ? 'The dates look right' : 'This notice may not follow the rules'}
          </p>
          {result.flags.map((f) => (
            <p key={f.code} className="flex gap-2 text-sm text-red-800"><span aria-hidden="true">✗</span>{f.message}</p>
          ))}
          <p className="text-sm text-slate-700">{result.explanation}</p>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500">{result.rules}</span>
            <a href={result.source.url} target="_blank" rel="noreferrer" className="font-semibold text-teal-700 hover:underline">Source →</a>
          </div>
        </div>
      )}
    </form>
  );
}
