import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { askQuestion, getAskInfo, getDocument } from '../api.js';
import AgreementPage from '../components/AgreementPage.jsx';
import PageLoader from '../components/PageLoader.jsx';
import { buttonClass, inputClass } from '../components/Field.jsx';
import { ArrowRightIcon, ChatIcon, FileIcon, SparkleIcon } from '../components/icons.jsx';
import { useAuth } from '../auth.jsx';
import { useTenancy } from '../tenancy.jsx';

const SHELTER = 'https://england.shelter.org.uk/housing_advice';
const CITIZENS_ADVICE = 'https://www.citizensadvice.org.uk/housing/';
const SUGGESTIONS = [
  'Who fixes the boiler if it breaks?',
  'How much notice do I need to give to leave?',
  'Can I keep a pet?',
  'Who pays the council tax?',
];

// Stage 8: ask questions about your agreement. The conversation lives only in
// this page's memory: nothing is saved, and it's gone when you leave.
export default function Ask() {
  const { tenancies, current: tenancy } = useTenancy();
  const [info, setInfo] = useState(null); // { agreements, limit, left }
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!tenancy) return;
    let latest = true;
    setInfo(null);
    setFailed(false);
    getAskInfo(tenancy.id)
      .then((data) => latest && setInfo(data))
      .catch(() => latest && setFailed(true));
    return () => { latest = false; };
  }, [tenancy]);

  if (tenancies === null || (tenancy && info === null && !failed)) return <PageLoader label="Loading" />;
  if (failed) return <p role="alert" className="text-red-700">Couldn't load this page. Try again in a moment.</p>;
  if (!tenancy || info.agreements.length === 0) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200/70">
        <ChatIcon className="mx-auto h-8 w-8 text-teal-700" />
        <h1 className="mt-3 text-2xl font-bold text-slate-900">Ask your agreement</h1>
        <p className="mt-2 text-slate-600">
          {tenancy ? 'Upload your tenancy agreement first, then ask questions about it here.' : 'Add your tenancy first.'}
        </p>
        <Link to={tenancy ? '/documents' : '/tenancy'} className={`${buttonClass} mt-5 inline-flex items-center gap-2`}>
          {tenancy ? 'Upload your agreement' : 'Add your tenancy'} <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </div>
    );
  }
  return <AskChat key={tenancy.id} tenancy={tenancy} info={info} />;
}

function AskChat({ tenancy, info }) {
  const { user } = useAuth();
  const [documentId, setDocumentId] = useState(info.agreements[0].id);
  const [left, setLeft] = useState(info.left);
  const [messages, setMessages] = useState([]); // { id, question, state, answer?, error? }
  const [draft, setDraft] = useState('');
  const [inputError, setInputError] = useState(null);
  const [opened, setOpened] = useState(null); // { documentId, page, quote }
  const [pagesByDoc, setPagesByDoc] = useState({});
  const [pagesError, setPagesError] = useState(false);
  const endRef = useRef(null);
  const busy = messages.some((m) => m.state === 'asking');
  const agreement = info.agreements.find((a) => a.id === documentId);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  async function ask(question, retryId) {
    const q = question.trim();
    if (q.length < 3) return setInputError('Type a question first.');
    if (q.length > 500) return setInputError('Keep it under 500 characters.');
    setInputError(null);
    const id = retryId ?? crypto.randomUUID();
    setMessages((ms) => (retryId
      ? ms.map((m) => (m.id === id ? { ...m, state: 'asking', error: null } : m))
      : [...ms, { id, question: q, documentId, state: 'asking' }]));
    if (!retryId) setDraft('');
    try {
      const answer = await askQuestion(tenancy.id, q, documentId);
      setLeft(answer.left);
      setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, state: 'answered', answer } : m)));
    } catch (err) {
      if (err.status === 429) setLeft(0);
      setMessages((ms) => ms.map((m) => (m.id === id
        ? { ...m, state: 'failed', error: err.message, canRetry: err.status !== 429 }
        : m)));
    }
  }

  // Opens the page a quote is on, loading that agreement's pages once.
  async function openQuote(docId, quote) {
    setOpened({ documentId: docId, page: quote.page, quote: quote.text });
    if (pagesByDoc[docId]) return;
    setPagesError(false);
    try {
      const { pages } = await getDocument(tenancy.id, docId);
      setPagesByDoc((all) => ({ ...all, [docId]: pages }));
    } catch {
      setPagesError(true);
    }
  }

  const openedPages = opened && pagesByDoc[opened.documentId];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* ---- Header ---- */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-teal-700">
            <ChatIcon className="h-4 w-4" /> {tenancy.nickname} · answers quote your agreement
          </p>
          <h1 className="mt-1 text-3xl font-bold text-slate-900">Ask your agreement</h1>
          <p className="mt-1 text-slate-600">
            Ask in plain English. Every answer quotes the clause and page it comes from.
          </p>
        </div>
        <span
          data-testid="questions-left"
          className={`rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ${
            left > 0 ? 'bg-teal-50 text-teal-900 ring-teal-100' : 'bg-amber-50 text-amber-900 ring-amber-200'
          }`}
        >
          {left} of {info.limit} questions left today
        </span>
      </div>

      {/* ---- Which agreement ---- */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-5 py-3 shadow-sm ring-1 ring-slate-200/70">
        <FileIcon className="h-5 w-5 shrink-0 text-teal-700" />
        {info.agreements.length > 1 ? (
          <label className="flex min-w-0 flex-1 items-center gap-3 text-sm">
            <span className="shrink-0 font-medium text-slate-700">Asking about</span>
            <select className={inputClass} value={documentId} onChange={(e) => setDocumentId(e.target.value)} disabled={busy}>
              {info.agreements.map((a) => (
                <option key={a.id} value={a.id}>{a.name} ({a.pageCount} pages)</option>
              ))}
            </select>
          </label>
        ) : (
          <p className="min-w-0 flex-1 text-sm text-slate-700">
            Asking about <strong className="text-slate-900">{agreement.name}</strong> · {agreement.pageCount} pages
          </p>
        )}
        <span className="text-xs text-slate-500">Questions aren't saved.</span>
      </div>

      <div className={`grid gap-5 ${opened ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]' : ''}`}>
        {/* ---- Conversation ---- */}
        <section aria-label="Conversation" className="flex min-h-96 flex-col rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70">
          <ol className="flex-1 space-y-5 p-5">
            {messages.length === 0 && (
              <li className="py-6 text-center text-slate-500">
                <SparkleIcon className="mx-auto h-6 w-6 text-teal-600" />
                <p className="mt-2">Ask anything your agreement might answer, or try one of these:</p>
              </li>
            )}
            {messages.map((m) => (
              <Message
                key={m.id}
                message={m}
                initials={initialsOf(user?.name)}
                docName={info.agreements.find((a) => a.id === m.documentId)?.name}
                openedQuote={opened}
                onOpen={(quote) => openQuote(m.documentId, quote)}
                onRetry={() => ask(m.question, m.id)}
              />
            ))}
            <li ref={endRef} aria-hidden="true" />
          </ol>

          <div className="border-t border-slate-100 p-4">
            <div className="mb-3 flex flex-wrap gap-2" aria-label="Suggested questions">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={busy || left === 0}
                  onClick={() => ask(s)}
                  className="rounded-full bg-slate-50 px-3 py-1 text-xs text-slate-700 ring-1 ring-slate-200 hover:bg-teal-50 hover:text-teal-900 disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                ask(draft);
              }}
            >
              <input
                className={inputClass}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={500}
                placeholder="Ask about your agreement, e.g. Who fixes the boiler?"
                aria-label="Your question"
                disabled={left === 0}
              />
              <button type="submit" disabled={busy || left === 0} className={`${buttonClass} shrink-0`}>
                {busy ? 'Asking…' : 'Ask'}
              </button>
            </form>
            {inputError && <p role="alert" className="mt-2 text-sm text-red-700">{inputError}</p>}
            {left === 0 && (
              <p className="mt-2 text-sm text-amber-800">You've used today's 20 questions. You can ask more tomorrow.</p>
            )}
          </div>
        </section>

        {/* ---- The page a quote comes from ---- */}
        {opened && (
          <div className="lg:sticky lg:top-20 lg:self-start">
            {pagesError ? (
              <p role="alert" className="rounded-2xl bg-white p-5 text-red-700 ring-1 ring-slate-200/70">Couldn't open that page.</p>
            ) : openedPages ? (
              <AgreementPage
                pages={openedPages}
                pageNumber={opened.page}
                quote={opened.quote}
                action={
                  <button onClick={() => setOpened(null)} className="text-sm text-slate-500 hover:text-slate-900">
                    Close
                  </button>
                }
              />
            ) : (
              <PageLoader label="Opening page" />
            )}
          </div>
        )}
      </div>

      <p className="rounded-2xl bg-white/70 px-5 py-4 text-center text-xs text-slate-500 ring-1 ring-slate-200/70">
        Answers only repeat what your agreement says. LeaseSync explains your agreement; it isn't legal advice. Get help from{' '}
        <a href={SHELTER} target="_blank" rel="noreferrer" className="font-medium text-teal-700 underline">Shelter</a>{' '}
        or{' '}
        <a href={CITIZENS_ADVICE} target="_blank" rel="noreferrer" className="font-medium text-teal-700 underline">Citizens Advice</a>.
      </p>
    </div>
  );
}

function initialsOf(name) {
  return (name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'You';
}

function Message({ message: m, initials, docName, openedQuote, onOpen, onRetry }) {
  return (
    <>
      <li className="flex justify-end gap-3">
        <p className="max-w-[80%] rounded-2xl rounded-tr-sm bg-teal-700 px-4 py-2.5 text-white" data-testid="question">
          {m.question}
        </p>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-100 text-xs font-bold text-teal-900" aria-hidden="true">
          {initials}
        </span>
      </li>

      <li className="flex gap-3" aria-label="Answer">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white" aria-hidden="true">
          <ChatIcon className="h-4 w-4" />
        </span>
        <div className="min-w-0 max-w-[85%] flex-1">
          {m.state === 'asking' && (
            <p role="status" className="inline-flex items-center gap-2 rounded-2xl rounded-tl-sm bg-slate-50 px-4 py-2.5 text-slate-600 ring-1 ring-slate-200">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-teal-600 border-t-transparent" aria-hidden="true" />
              Reading your agreement…
            </p>
          )}

          {m.state === 'failed' && (
            <div role="alert" className="rounded-2xl rounded-tl-sm bg-amber-50 px-4 py-3 text-amber-900 ring-1 ring-amber-200">
              <p>{m.error}</p>
              {m.canRetry && (
                <button onClick={onRetry} className="mt-2 text-sm font-semibold underline">Try again</button>
              )}
            </div>
          )}

          {m.state === 'answered' && m.answer.found && (
            <div className="rounded-2xl rounded-tl-sm bg-slate-50 px-4 py-3 ring-1 ring-slate-200">
              <p className="text-slate-900" data-testid="answer">{m.answer.answer}</p>
              <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">From your agreement</p>
              <ul className="mt-1.5 space-y-2">
                {m.answer.quotes.map((q, i) => {
                  const active = openedQuote?.documentId === m.documentId && openedQuote.page === q.page && openedQuote.quote === q.text;
                  return (
                    <li key={i}>
                      <button
                        type="button"
                        onClick={() => onOpen(q)}
                        aria-label={`Open page ${q.page}`}
                        className={`block w-full rounded-xl bg-white px-3 py-2 text-left ring-1 hover:ring-teal-400 ${active ? 'ring-2 ring-teal-600' : 'ring-slate-200'}`}
                      >
                        <span className="block font-serif text-sm italic text-slate-700">“{q.text}”</span>
                        <span className="mt-1 block text-xs font-semibold text-teal-700">Page {q.page}{docName ? ` · ${docName}` : ''} →</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {m.state === 'answered' && !m.answer.found && (
            <div className="rounded-2xl rounded-tl-sm bg-amber-50 px-4 py-3 ring-1 ring-amber-200">
              <p className="font-semibold text-amber-900" data-testid="answer">{m.answer.answer}</p>
              <p className="mt-1 text-sm text-amber-900/80">
                Try asking in other words. If it matters, check with{' '}
                <a href={SHELTER} target="_blank" rel="noreferrer" className="underline">Shelter</a> or{' '}
                <a href={CITIZENS_ADVICE} target="_blank" rel="noreferrer" className="underline">Citizens Advice</a>.
              </p>
            </div>
          )}
        </div>
      </li>
    </>
  );
}
