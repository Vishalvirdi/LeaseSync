import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  confirmTerm, extractDocumentTerms, getDocument, getTerms, listDocuments, skipTerm,
} from '../api.js';
import AgreementPage from '../components/AgreementPage.jsx';
import AiProgress from '../components/AiProgress.jsx';
import PageLoader, { SWITCH_LOADER_MS, useMinimumLoading } from '../components/PageLoader.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { buttonClass, inputClass } from '../components/Field.jsx';
import { ArrowRightIcon, CheckCircleIcon, FileIcon, ShieldIcon, SparkleIcon } from '../components/icons.jsx';
import { longDate, money } from '../keyDates.js';
import { useTenancy } from '../tenancy.jsx';

const SHELTER = 'https://england.shelter.org.uk/housing_advice';
const CITIZENS_ADVICE = 'https://www.citizensadvice.org.uk/housing/';
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const READ_STEPS = ['Sending the cleaned text to AI', 'Reading the key terms', 'Checking every quote against its page'];
const LETTER_KIND_LABELS = {
  RENT_INCREASE: 'Rent increase notice',
  INSPECTION: 'Inspection visit',
  GAS_SAFETY: 'Gas safety check',
  REPAIR: 'Repairs',
  OTHER: 'Something else',
};
const docLabel = (d) => `${d.kind === 'LETTER' ? 'Letter: ' : ''}${d.name} (${d.pageCount} pages)`;
const ordinal = (n) => `${n}${['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;

// How a term's value reads on screen.
function showValue(term, allTerms) {
  const v = term.value;
  switch (term.kind) {
    case 'money': return money(v);
    case 'choice': return v === 'WEEKLY' ? 'Weekly' : 'Monthly';
    case 'day': {
      const weekly = allTerms.find((t) => t.key === 'rentFrequency')?.value === 'WEEKLY';
      return weekly ? `Every ${WEEKDAYS[v - 1] ?? v}` : `The ${ordinal(v)} of each month`;
    }
    case 'date': return longDate(v);
    case 'yesno': return v ? 'Yes' : 'No';
    case 'letterKind': return LETTER_KIND_LABELS[v] ?? v;
    default: return v;
  }
}

export default function Review() {
  const { tenancies, current: tenancy } = useTenancy();
  const [params, setParams] = useSearchParams();
  const [agreements, setAgreements] = useState(null);
  const [failed, setFailed] = useState(false);
  // Set once the user picks another agreement from the dropdown, so the
  // switch shows its own short loader (the first open uses the page loader).
  const [switched, setSwitched] = useState(false);

  // The tenancy's agreements, then its letters (Stage 9), newest first.
  useEffect(() => {
    if (!tenancy) return;
    let latest = true;
    setAgreements(null);
    listDocuments(tenancy.id)
      .then(({ documents }) => latest && setAgreements([
        ...documents.filter((d) => d.kind === 'AGREEMENT'),
        ...documents.filter((d) => d.kind === 'LETTER'),
      ]))
      .catch(() => latest && setFailed(true));
    return () => { latest = false; };
  }, [tenancy]);

  const docId = params.get('doc') && agreements?.some((d) => d.id === params.get('doc'))
    ? params.get('doc')
    : agreements?.[0]?.id;

  if (tenancies === null || (tenancy && agreements === null && !failed)) {
    return <PageLoader label="Loading your terms" />;
  }
  if (failed) return <p role="alert" className="text-red-700">Couldn't load your documents.</p>;
  if (!tenancy || agreements.length === 0) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200/70">
        <h1 className="text-2xl font-bold text-slate-900">Review extracted terms</h1>
        <p className="mt-2 text-slate-600">
          {tenancy ? 'Upload your tenancy agreement or a letter first, then what it says appears here.' : 'Add your tenancy first.'}
        </p>
        <Link to={tenancy ? '/documents' : '/tenancy'} className={`${buttonClass} mt-5 inline-flex items-center gap-2`}>
          {tenancy ? 'Upload your agreement' : 'Add your tenancy'} <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  return (
    <ReviewDocument
      key={docId}
      tenancy={tenancy}
      documentId={docId}
      agreements={agreements}
      minLoadingMs={switched ? SWITCH_LOADER_MS : 0}
      onPick={(id) => {
        setSwitched(true);
        setParams({ doc: id });
      }}
    />
  );
}

function ReviewDocument({ tenancy, documentId, agreements, minLoadingMs, onPick }) {
  const { refresh } = useTenancy();
  const [data, setData] = useState(null);
  const [pages, setPages] = useState(null);
  const [state, setState] = useState('loading'); // loading | ready | failed
  const [reading, setReading] = useState(false);
  const [aiMessage, setAiMessage] = useState(null);
  const [progress, setProgress] = useState(null); // the AI progress card, or null
  const [selectedId, setSelectedId] = useState(null);
  const [askReadAgain, setAskReadAgain] = useState(false);
  // Opening an agreement: a centred loader, for at least minLoadingMs.
  const opening = useMinimumLoading(state === 'loading', minLoadingMs, documentId);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const [t, d] = await Promise.all([getTerms(tenancy.id, documentId), getDocument(tenancy.id, documentId)]);
      setData(t);
      setPages(d.pages);
      setState('ready');
    } catch {
      setState('failed');
    }
  }, [tenancy.id, documentId]);
  useEffect(() => { load(); }, [load]);

  async function read() {
    setAskReadAgain(false);
    setReading(true);
    setAiMessage(null);
    setProgress({ current: 0, startedAt: Date.now(), state: 'working' });
    const tick = setTimeout(() => setProgress((p) => (p && p.state === 'working' ? { ...p, current: 1 } : p)), 600);
    try {
      const result = await extractDocumentTerms(tenancy.id, documentId);
      clearTimeout(tick);
      setProgress((p) => ({ ...p, current: 2 }));
      await new Promise((r) => setTimeout(r, 500));
      setData(result);
      setSelectedId(result.terms[0]?.id ?? null);
      setProgress(null);
      setAiMessage(
        result.dropped
          ? `${result.terms.length} terms read. ${result.dropped} more were left out because their quote wasn't on the page.`
          : `${result.terms.length} terms read.`
      );
    } catch (err) {
      clearTimeout(tick);
      setProgress((p) => ({ ...p, state: 'error', message: err.message }));
    } finally {
      setReading(false);
    }
  }

  // Confirm or skip, then show the updated list. Confirmed terms may have
  // changed the tenancy, so the shared tenancy list is refreshed too.
  async function act(fn) {
    const result = await fn();
    setData(result);
    refresh();
    return result;
  }

  const terms = data?.terms ?? [];
  const selected = terms.find((t) => t.id === selectedId) ?? terms[0];
  const isLetter = agreements.find((d) => d.id === documentId)?.kind === 'LETTER';
  const doc = data?.document;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* ---- Header ---- */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-teal-700">
            <ShieldIcon className="h-4 w-4" /> {tenancy.nickname} · checking what the AI read
          </p>
          <h1 className="mt-1 text-3xl font-bold text-slate-900">Review extracted terms</h1>
          <p className="mt-1 text-slate-600">
            {isLetter
              ? 'Check each detail against its quote. Confirmed dates go on your calendar, and a rent increase is checked against the rules.'
              : 'Check each term against its quote. Nothing reaches your tenancy until you confirm it.'}
          </p>
        </div>
        {!opening && data && data.progress.total > 0 && <Progress progress={data.progress} />}
      </div>

      {agreements.length > 1 && (
        <label className="flex max-w-lg items-center gap-3 text-sm">
          <span className="shrink-0 font-medium text-slate-700">Document</span>
          <select className={inputClass} value={documentId} onChange={(e) => onPick(e.target.value)}>
            {agreements.map((a) => (
              <option key={a.id} value={a.id}>{docLabel(a)}</option>
            ))}
          </select>
        </label>
      )}

      {state === 'failed' && (
        <div role="alert" className="space-y-3">
          <p className="text-red-700">Couldn't load this document.</p>
          <button onClick={load} className={buttonClass}>Try again</button>
        </div>
      )}
      {opening && state !== 'failed' && <PageLoader label="Opening document" />}

      {!opening && state === 'ready' && doc && (
        <>
          {/* ---- Not read yet / read again ---- */}
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-5 py-4 shadow-sm ring-1 ring-slate-200/70">
            <FileIcon className="h-5 w-5 shrink-0 text-teal-700" />
            <p className="min-w-0 flex-1 text-sm text-slate-700">
              <strong className="text-slate-900">{doc.name}</strong> · {doc.pageCount} pages ·{' '}
              {doc.extractedAt ? `read ${longDate(doc.extractedAt.slice(0, 10))}` : 'not read by AI yet'}
              {doc.textDeletedAt && ' · its text was deleted after 30 days (confirmed dates are kept)'}
            </p>
            {!doc.textDeletedAt && <button
              onClick={() => (doc.extractedAt ? setAskReadAgain(true) : read())}
              disabled={reading}
              className={doc.extractedAt
                ? 'rounded-lg px-3 py-1.5 text-sm font-medium text-teal-700 ring-1 ring-teal-200 hover:bg-teal-50 disabled:opacity-60'
                : `${buttonClass} inline-flex items-center gap-2`}
            >
              <SparkleIcon className="h-4 w-4" />
              {reading ? 'Reading…' : doc.extractedAt ? 'Read again' : isLetter ? 'Read letter with AI' : 'Read terms with AI'}
            </button>}
            {aiMessage && <p aria-live="polite" className="basis-full text-sm text-slate-600" data-testid="ai-message">{aiMessage}</p>}
          </div>

          {progress && (
            <AiProgress
              title="Reading the key terms"
              steps={READ_STEPS}
              current={progress.current}
              startedAt={progress.startedAt}
              state={progress.state}
              message={progress.message}
              action={progress.state === 'error' && (
                <div className="flex gap-2">
                  <button onClick={read} className={buttonClass}>Try again</button>
                  <button onClick={() => setProgress(null)} className="text-sm text-slate-500 hover:text-slate-800">Dismiss</button>
                </div>
              )}
            />
          )}

          {doc.extractedAt && terms.length === 0 && (
            <p className="rounded-2xl bg-white px-5 py-8 text-center text-slate-600 shadow-sm ring-1 ring-slate-200/70">
              {isLetter
                ? 'No dates or rent details could be read from this letter. You can add dates yourself on the Calendar page.'
                : 'No key terms could be read from this document. You can still type the basics in under My tenancies.'}
            </p>
          )}

          {isLetter && <LetterCheck terms={terms} flags={data.flags} />}

          {terms.length > 0 && (
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <ul className="space-y-3" aria-label="Terms">
                {terms.map((t) => (
                  <TermCard
                    key={t.id}
                    term={t}
                    allTerms={terms}
                    selected={selected?.id === t.id}
                    onSelect={() => setSelectedId(t.id)}
                    onConfirm={(value) => act(() => confirmTerm(tenancy.id, documentId, t.id, value))}
                    onSkip={() => act(() => skipTerm(tenancy.id, documentId, t.id))}
                  />
                ))}
              </ul>
              <div className="lg:sticky lg:top-20 lg:self-start">
                <AgreementPage pages={pages} pageNumber={selected?.page} quote={selected?.quote} caption={selected && `Quote for: ${selected.label}`} />
              </div>
            </div>
          )}

          {data.progress.total > 0 && data.progress.confirmed + data.progress.skipped === data.progress.total && (
            <div role="status" className="flex flex-wrap items-center gap-3 rounded-2xl bg-teal-50 px-5 py-4 text-teal-900 ring-1 ring-teal-100">
              <CheckCircleIcon className="h-5 w-5" />
              {isLetter ? (
                <>
                  <span className="flex-1">All details checked. Confirmed dates are now on your calendar.</span>
                  <Link to="/calendar" className="font-semibold underline">See Calendar</Link>
                </>
              ) : (
                <>
                  <span className="flex-1">All terms checked. Confirmed values are now on your tenancy.</span>
                  <Link to="/tenancy" className="font-semibold underline">See My tenancies</Link>
                </>
              )}
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={askReadAgain}
        tone="primary"
        title="Read this agreement again?"
        message="The AI reads it from scratch. Terms you've confirmed or skipped here go back to unchecked; values already on your tenancy stay as they are."
        confirmLabel="Read again"
        onConfirm={read}
        onCancel={() => setAskReadAgain(false)}
      />

      <p className="rounded-2xl bg-white/70 px-5 py-4 text-center text-xs text-slate-500 ring-1 ring-slate-200/70">
        The AI only reads and quotes your agreement. LeaseSync explains your agreement; it isn't legal advice. Get help from{' '}
        <a href={SHELTER} target="_blank" rel="noreferrer" className="font-medium text-teal-700 underline">Shelter</a>{' '}
        or{' '}
        <a href={CITIZENS_ADVICE} target="_blank" rel="noreferrer" className="font-medium text-teal-700 underline">Citizens Advice</a>.
      </p>
    </div>
  );
}

// Stage 9: what the rules say about a confirmed rent increase letter.
// The flags are worked out on the server (checkRentIncreaseLetter).
function LetterCheck({ terms, flags }) {
  const confirmed = (key) => terms.find((t) => t.key === key && t.status === 'CONFIRMED');
  const isIncrease = confirmed('letterKind')?.value === 'RENT_INCREASE';
  const checked = isIncrease && confirmed('letterDate') && confirmed('newRentFrom');

  if (flags.length > 0) {
    return (
      <section aria-label="Rent increase check" className="space-y-3 rounded-2xl bg-amber-50 px-5 py-4 ring-1 ring-amber-200">
        <p className="flex items-center gap-2 font-semibold text-amber-900">
          <ShieldIcon className="h-5 w-5" /> This rent increase may not follow the rules
        </p>
        <ul className="space-y-2">
          {flags.map((f) => (
            <li key={f.kind} className="text-sm text-amber-950" data-testid="letter-flag">
              <strong className="font-semibold">{f.title}.</strong> {f.explanation}
            </li>
          ))}
        </ul>
        <p className="text-xs text-amber-900/80">
          Rules: England, from 1 May 2026. This isn't legal advice. Before paying a new amount, get advice from{' '}
          <a href={flags[0].source.url} target="_blank" rel="noreferrer" className="font-medium underline">{flags[0].source.name}</a>{' '}
          or <a href={CITIZENS_ADVICE} target="_blank" rel="noreferrer" className="font-medium underline">Citizens Advice</a>.
        </p>
      </section>
    );
  }
  if (checked) {
    return (
      <section aria-label="Rent increase check" className="flex items-start gap-3 rounded-2xl bg-teal-50 px-5 py-4 text-sm text-teal-900 ring-1 ring-teal-100">
        <CheckCircleIcon className="mt-0.5 h-5 w-5 shrink-0" />
        <p>
          The dates look right: at least 2 months' notice, and at least 12 months since the last increase. Also check
          it's on the official form. Rules: England, from 1 May 2026; not legal advice.
        </p>
      </section>
    );
  }
  if (isIncrease) {
    return (
      <p className="rounded-2xl bg-white px-5 py-3 text-sm text-slate-600 ring-1 ring-slate-200/70">
        Confirm the letter's date and when the new rent starts, and we'll check the notice against the rules.
      </p>
    );
  }
  return null;
}

function Progress({ progress }) {
  const done = progress.confirmed + progress.skipped;
  const pct = Math.round((progress.confirmed / progress.total) * 100);
  return (
    <div className="w-64 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70">
      <p className="text-sm font-semibold text-slate-900" data-testid="progress">
        {progress.confirmed} of {progress.total} terms confirmed
      </p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
        <div className="h-full rounded-full bg-teal-600 transition-all" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1.5 text-xs text-slate-500">{progress.total - done} left to check</p>
    </div>
  );
}

function TermCard({ term, allTerms, selected, onSelect, onConfirm, onSkip }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  function startEdit() {
    setError(null);
    setDraft(
      term.kind === 'money' ? (term.value / 100).toFixed(2)
        : term.kind === 'yesno' ? String(term.value)
          : String(term.value)
    );
    setEditing(true);
  }

  function draftValue() {
    switch (term.kind) {
      case 'money': {
        const n = Number(String(draft).replace(/[£,\s]/g, ''));
        return Number.isFinite(n) && draft.trim() !== '' ? Math.round(n * 100) : NaN;
      }
      case 'day': return Number(draft);
      case 'yesno': return draft === 'true';
      default: return draft;
    }
  }

  async function run(fn) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setEditing(false);
    } catch (err) {
      setError(err.fields?.value?.[0] || err.message);
    } finally {
      setBusy(false);
    }
  }

  const statusStyle = {
    CONFIRMED: 'ring-teal-300 bg-teal-50/40',
    SKIPPED: 'ring-slate-200 bg-slate-50 opacity-75',
    PENDING: 'ring-slate-200/70 bg-white',
  }[term.status];

  return (
    <li
      aria-label={term.label}
      className={`rounded-2xl p-4 shadow-sm ring-1 transition ${statusStyle} ${selected ? 'outline outline-2 outline-teal-600' : ''}`}
    >
      <button type="button" onClick={onSelect} className="block w-full text-left">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{term.label}</span>
          {term.checkThis && term.status === 'PENDING' && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Check this</span>
          )}
          {term.status === 'CONFIRMED' && (
            <span className="rounded-full bg-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-900">
              Confirmed{term.edited ? ' (edited)' : ''}
            </span>
          )}
          {term.status === 'SKIPPED' && (
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700">Skipped</span>
          )}
          <span className="ml-auto text-xs text-slate-400">{Math.round(term.confidence * 100)}% sure</span>
        </div>
        <p className="mt-1 text-lg font-semibold text-slate-900" data-testid="term-value">{showValue(term, allTerms)}</p>
        <blockquote className="mt-2 border-l-2 border-teal-300 pl-3 font-serif text-sm italic text-slate-700">
          “{term.quote}”
        </blockquote>
        <p className="mt-1.5 text-xs font-medium text-teal-700">Page {term.page}</p>
      </button>

      {editing ? (
        <div className="mt-3 space-y-2">
          <EditInput kind={term.kind} value={draft} onChange={setDraft} label={term.label} />
          <div className="flex gap-2">
            <button onClick={() => run(() => onConfirm(draftValue()))} disabled={busy} className={buttonClass}>
              Save and confirm
            </button>
            <button onClick={() => setEditing(false)} disabled={busy}
              className="rounded-md px-3 py-2 text-sm text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        term.status !== 'CONFIRMED' && (
          <div className="mt-3 flex items-center justify-end gap-2">
            <button onClick={() => run(onSkip)} disabled={busy || term.status === 'SKIPPED'}
              aria-label={`Skip ${term.label}`}
              className="rounded-md px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-50">
              Skip
            </button>
            <button onClick={startEdit} disabled={busy} aria-label={`Edit ${term.label}`}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-800 ring-1 ring-slate-200 hover:bg-slate-50">
              Edit
            </button>
            <button onClick={() => run(() => onConfirm(undefined))} disabled={busy} aria-label={`Confirm ${term.label}`}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-teal-800">
              <CheckCircleIcon className="h-4 w-4" /> Confirm
            </button>
          </div>
        )
      )}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </li>
  );
}

function EditInput({ kind, value, onChange, label }) {
  const common = { className: inputClass, value, onChange: (e) => onChange(e.target.value), 'aria-label': `New value for ${label}` };
  switch (kind) {
    case 'money': return <input {...common} inputMode="decimal" placeholder="e.g. 1150.00" />;
    case 'day': return <input {...common} type="number" min="1" max="31" />;
    case 'date': return <input {...common} type="date" />;
    case 'choice':
      return (
        <select {...common}>
          <option value="MONTHLY">Monthly</option>
          <option value="WEEKLY">Weekly</option>
        </select>
      );
    case 'yesno':
      return (
        <select {...common}>
          <option value="true">Yes</option>
          <option value="false">No</option>
        </select>
      );
    default: return <input {...common} maxLength={300} />;
  }
}
