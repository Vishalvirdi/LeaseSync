import { useCallback, useEffect, useState } from 'react';
import { useTenancy } from '../tenancy.jsx';
import PageLoader from '../components/PageLoader.jsx';
import { Link } from 'react-router';
import { getDashboard } from '../api.js';
import { buttonClass } from '../components/Field.jsx';
import { KINDS, longDate, money, weekday } from '../keyDates.js';
import {
  ArrowRightIcon, CalendarIcon, CheckCircleIcon, DoorIcon, PoundIcon,
  RepeatIcon, ShieldIcon, SparkleIcon,
} from '../components/icons.jsx';

const SHELTER = 'https://england.shelter.org.uk/housing_advice';
const CITIZENS_ADVICE = 'https://www.citizensadvice.org.uk/housing/';
const SHELTER_NOTICE = 'https://england.shelter.org.uk/housing_advice/private_renting';

const dueText = (days) =>
  days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `Due in ${days} days`;
const inText = (days) => (days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`);

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ordinal = (n) => `${n}${['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;
const rentRule = (t) =>
  t.rentFrequency === 'WEEKLY'
    ? `Every ${WEEKDAYS[t.rentDueDay - 1]}`
    : `On the ${ordinal(t.rentDueDay)} of each month`;

export default function Dashboard() {
  const { tenancies, current } = useTenancy();
  const [data, setData] = useState(null);
  const [state, setState] = useState('loading'); // loading | ready | failed
  const currentId = current?.id;

  // Reload when the tenancy chosen in the sidebar changes. A newer request
  // replaces an older one, so a slow reply can't show the wrong tenancy.
  const load = useCallback(() => {
    if (tenancies === null) return;
    setState('loading');
    let latest = true;
    getDashboard(currentId)
      .then((d) => {
        if (!latest) return;
        setData(d);
        setState('ready');
      })
      .catch(() => latest && setState('failed'));
    return () => {
      latest = false;
    };
  }, [tenancies, currentId]);
  useEffect(load, [load]);

  if (state === 'loading' || !data) return <PageLoader label="Loading your home" />;
  if (state === 'failed') {
    return (
      <div role="alert" className="space-y-3">
        <p className="text-red-700">Couldn't load your home page.</p>
        <button onClick={load} className={buttonClass}>Try again</button>
      </div>
    );
  }

  const firstName = (data.name || '').trim().split(/\s+/)[0];
  const greeting = firstName ? `Hi ${firstName}` : 'Hi there';

  if (!data.tenancy) return <Welcome greeting={greeting} />;

  const t = data.tenancy;
  const next = data.upcoming[0];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* ---- Greeting ---- */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">
            Active tenancy · {t.postcode}
            <span className="ml-2 font-normal normal-case tracking-normal text-slate-500">
              since {longDate(t.startDate)}
            </span>
          </p>
          <h1 className="mt-1 text-3xl font-bold text-slate-900">{greeting}</h1>
          <p className="mt-1 text-slate-600">Here's what's coming up for {t.nickname}.</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800 ring-1 ring-teal-100">
          <ShieldIcon className="h-4 w-4" />
          Rules: England, from 1 May 2026
        </span>
      </div>

      {/* ---- Three key numbers ---- */}
      <div className="grid gap-4 md:grid-cols-3">
        <StatCard
          label="Upcoming payment"
          icon={PoundIcon}
          value={money(t.rentPence)}
          sub={next ? `Due on ${longDate(next.date)}` : ''}
          pill={next && { text: dueText(next.daysAway), tone: next.daysAway <= 3 ? 'amber' : 'teal' }}
          aside={t.rentFrequency === 'WEEKLY' ? 'Weekly' : 'Monthly'}
        />
        <StatCard
          label="Deposit"
          icon={ShieldIcon}
          value={t.depositPence != null ? money(t.depositPence) : 'Not added'}
          sub={t.depositScheme ? `Scheme: ${t.depositScheme}` : 'Which scheme protects it?'}
          pill={
            t.depositScheme
              ? { text: 'Scheme recorded', tone: 'teal' }
              : { text: 'Add your deposit details', tone: 'slate', to: '/tenancy' }
          }
        />
        <StatCard
          label="Notice to leave"
          icon={DoorIcon}
          value="2 months"
          sub="Usual notice you give to leave"
          pill={{ text: 'Source: Shelter', tone: 'slate', href: SHELTER_NOTICE }}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        {/* ---- Coming up ---- */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              Coming up
              <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-xs font-medium text-slate-600">
                {data.upcoming.length} items
              </span>
            </h2>
            <span className="text-xs text-slate-500">Worked out from your tenancy details</span>
          </div>

          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70">
            {data.upcoming.map((item) => {
              const isRent = item.kind === 'RENT_DUE';
              const kind = KINDS[item.kind] ?? KINDS.OTHER;
              return (
                <li key={item.id} className="flex items-start gap-4 px-5 py-4">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${kind.badge}`}>
                    {isRent ? <PoundIcon className="h-5 w-5" /> : <CalendarIcon className="h-5 w-5" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                      {isRent ? `Rent due · ${money(item.amountPence)}` : item.title}
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${kind.badge}`}>
                        {kind.label}
                      </span>
                    </p>
                    <p className="text-sm text-slate-700">
                      {weekday(item.date)} {longDate(item.date)}
                    </p>
                    <p className="text-xs text-slate-500">{isRent ? rentRule(t) : 'Added by you'}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={`text-xs font-semibold ${item.daysAway <= 3 ? 'text-amber-700' : 'text-teal-700'}`}>
                      {isRent ? dueText(item.daysAway) : inText(item.daysAway)}
                    </p>
                    {isRent && (
                      <p className="mt-0.5 flex items-center justify-end gap-1 text-xs text-slate-500">
                        <RepeatIcon className="h-3.5 w-3.5" />
                        {t.rentFrequency === 'WEEKLY' ? 'Weekly' : 'Monthly'}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <Link
            to="/calendar"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:text-teal-800 hover:underline"
          >
            View all dates in Calendar <ArrowRightIcon className="h-4 w-4" />
          </Link>

          {/* Tenancy details */}
          <div className="grid gap-4 pt-2 sm:grid-cols-2">
            <DetailCard label="Your tenancy" title={t.nickname} sub={`${t.postcode} · since ${longDate(t.startDate)}`} />
            <DetailCard label="Rent" title={`${money(t.rentPence)} ${t.rentFrequency === 'WEEKLY' ? 'a week' : 'a month'}`} sub={rentRule(t)} />
          </div>
          <Link
            to="/tenancy"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:text-teal-800 hover:underline"
          >
            Edit tenancy details <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </section>

        {/* ---- Right column: what's next ---- */}
        <aside className="space-y-4">
          {data.letterWarnings?.length > 0 && (
            <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-amber-200" data-testid="letter-warning-card">
              <div className="h-1 bg-amber-500" />
              <div className="space-y-3 p-5">
                <p className="flex items-center gap-2 font-semibold text-slate-900">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-100 font-bold text-amber-700" aria-hidden="true">!</span>
                  {data.letterWarnings.length === 1
                    ? 'A rent increase letter may not follow the rules'
                    : `${data.letterWarnings.length} rent increase letters may not follow the rules`}
                </p>
                <p className="text-sm text-slate-600">Check it before you pay a new amount.</p>
                <Link to={`/review?doc=${data.letterWarnings[0].documentId}`} className={`${buttonClass} inline-flex w-full items-center justify-center gap-2`}>
                  Open the letter <ArrowRightIcon className="h-4 w-4" />
                </Link>
              </div>
            </div>
          )}
          {data.flagsCount > 0 ? (
            <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-amber-200" data-testid="flags-card">
              <div className="h-1 bg-amber-500" />
              <div className="space-y-3 p-5">
                <p className="flex items-center gap-2 font-semibold text-slate-900">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-100 font-bold text-amber-700" aria-hidden="true">!</span>
                  {data.flagsCount} {data.flagsCount === 1 ? 'clause may' : 'clauses may'} no longer apply
                </p>
                <p className="text-sm text-slate-600">
                  Some wording in your agreement may be out of date under the rules from 1 May 2026.
                </p>
                <Link to="/clauses" className={`${buttonClass} inline-flex w-full items-center justify-center gap-2`}>
                  <ShieldIcon className="h-4 w-4" /> Review clauses
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
              <p className="flex items-center gap-2 font-semibold text-slate-900">
                <DoorIcon className="h-5 w-5 text-teal-700" /> Plan a move-out
              </p>
              <p className="text-sm text-slate-600">Pick the day you want to leave and see your notice deadline.</p>
              <Link to="/clauses" className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline">
                Open the planner <ArrowRightIcon className="h-4 w-4" />
              </Link>
            </div>
          )}
          <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70">
            <div className="h-1 bg-teal-700" />
            <div className="space-y-3 p-5">
              <p className="flex items-center gap-2 font-semibold text-slate-900">
                <SparkleIcon className="h-5 w-5 text-teal-700" />
                Coming to LeaseSync
              </p>
              <ul className="space-y-2.5 text-sm text-slate-600">
                {[
                  ['Email reminders', 'A reminder 7 days and 1 day before each date.'],
                ].map(([title, text]) => (
                  <li key={title} className="flex gap-2.5">
                    <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                    <span>
                      <span className="font-medium text-slate-800">{title}.</span> {text}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </aside>
      </div>

      <Disclaimer />
    </div>
  );
}

function Welcome({ greeting }) {
  return (
    <div className="mx-auto max-w-2xl space-y-6 pt-6">
      <div className="rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200/70">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
          <SparkleIcon className="h-6 w-6" />
        </span>
        <h1 className="mt-4 text-3xl font-bold text-slate-900">{greeting}</h1>
        <p className="mx-auto mt-2 max-w-md text-slate-600">
          Add the basics of your tenancy and we'll work out your rent days and key dates.
        </p>
        <Link to="/tenancy" className={`${buttonClass} mt-6 inline-flex items-center gap-2`}>
          Add your tenancy <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </div>
      <Disclaimer />
    </div>
  );
}

const PILL_TONES = {
  teal: 'bg-teal-50 text-teal-800 ring-teal-100',
  amber: 'bg-amber-50 text-amber-800 ring-amber-100',
  slate: 'bg-slate-100 text-slate-600 ring-slate-200',
};

function StatCard({ label, icon: Icon, value, sub, pill, aside }) {
  const pillClass = `inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${PILL_TONES[pill?.tone || 'slate']}`;
  const pillBody = pill && (
    <>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {pill.text}
    </>
  );
  return (
    <div className="relative overflow-hidden rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
      <span className="absolute -right-4 -top-4 flex h-16 w-16 items-end justify-start rounded-full bg-teal-50 pb-3 pl-3 text-teal-700">
        <Icon className="h-5 w-5" />
      </span>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
      <p className="text-sm text-slate-500">{sub}</p>
      <div className="mt-4 flex items-center justify-between gap-2">
        {pill?.to ? (
          <Link to={pill.to} className={`${pillClass} hover:underline`}>{pillBody}</Link>
        ) : pill?.href ? (
          <a href={pill.href} target="_blank" rel="noreferrer" className={`${pillClass} hover:underline`}>{pillBody}</a>
        ) : pill ? (
          <span className={pillClass}>{pillBody}</span>
        ) : (
          <span />
        )}
        {aside && <span className="text-xs text-slate-500">{aside}</span>}
      </div>
    </div>
  );
}

function DetailCard({ label, title, sub }) {
  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 font-semibold text-slate-900">{title}</p>
      <p className="text-sm text-slate-500">{sub}</p>
    </div>
  );
}

function Disclaimer() {
  return (
    <p className="rounded-2xl bg-white/70 px-5 py-4 text-center text-xs text-slate-500 ring-1 ring-slate-200/70">
      LeaseSync explains your agreement; it isn't legal advice. Get help from{' '}
      <a href={SHELTER} target="_blank" rel="noreferrer" className="font-medium text-teal-700 underline">Shelter</a>{' '}
      or{' '}
      <a href={CITIZENS_ADVICE} target="_blank" rel="noreferrer" className="font-medium text-teal-700 underline">Citizens Advice</a>.
    </p>
  );
}
