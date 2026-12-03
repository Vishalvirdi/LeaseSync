import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  deleteDocument, extractDocumentTerms, getDocument, getInbox, listDocuments, newInboxAddress, uploadDocument,
} from '../api.js';
import { useTenancy } from '../tenancy.jsx';
import AiProgress from '../components/AiProgress.jsx';
import PageLoader from '../components/PageLoader.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { buttonClass, inputClass } from '../components/Field.jsx';
import { ArrowRightIcon, ChatIcon, FileIcon, LockIcon, UploadIcon } from '../components/icons.jsx';
import { longDate } from '../keyDates.js';

const SHELTER = 'https://england.shelter.org.uk/housing_advice';
const CITIZENS_ADVICE = 'https://www.citizensadvice.org.uk/housing/';
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_FILES = 20; // server: up to 10 PDFs, or up to 20 photos

const STEPS_READ = [
  'Uploading your files', 'Reading each page', 'Removing personal details',
  'Asking AI for the key details', 'Checking every quote against its page',
];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const STATUS = {
  NEW: { label: 'Text read', tone: 'bg-slate-100 text-slate-700 ring-slate-200' },
  DONE: { label: 'Read by AI', tone: 'bg-teal-50 text-teal-800 ring-teal-100' },
  FAILED: { label: "AI couldn't read it", tone: 'bg-red-50 text-red-700 ring-red-100' },
};
const KIND = { AGREEMENT: 'Agreement', LETTER: 'Letter' };

export default function Documents() {
  const { tenancies, current } = useTenancy();
  // undefined = still loading, null = no tenancy yet
  const tenancy = tenancies === null ? undefined : current;
  const [docs, setDocs] = useState([]);
  const [state, setState] = useState('loading'); // loading | ready | failed
  const [openId, setOpenId] = useState(null);
  // The document waiting for "Delete" to be confirmed in the dialog.
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [reading, setReading] = useState(() => new Set()); // documents the AI is reading now
  const [progress, setProgress] = useState(null); // the progress card, or null

  // Reload when the tenancy chosen in the sidebar changes; ignore late replies.
  const load = useCallback(() => {
    if (!tenancy) return;
    setState('loading');
    let latest = true;
    listDocuments(tenancy.id)
      .then(({ documents }) => {
        if (!latest) return;
        setDocs(documents);
        setState('ready');
      })
      .catch(() => latest && setState('failed'));
    return () => {
      latest = false;
    };
  }, [tenancy]);
  useEffect(load, [load]);
  useEffect(() => setOpenId(null), [tenancy?.id]); // close the viewer on switch

  if (tenancy === null) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200/70">
        <h1 className="text-2xl font-bold text-slate-900">Your tenancy documents</h1>
        <p className="mt-2 text-slate-600">Add your tenancy first, then upload its agreement.</p>
        <Link to="/tenancy" className={`${buttonClass} mt-5 inline-flex items-center gap-2`}>
          Add your tenancy <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  // ---- Progress card: upload, then the AI reads each agreement ----
  function onUploadStart() {
    setProgress({
      steps: STEPS_READ,
      current: 0,
      startedAt: Date.now(),
      state: 'working',
    });
  }
  const onUploadFailed = () => setProgress(null); // the form shows the error itself
  const step = (current) => setProgress((p) => p && { ...p, current });

  // After an upload, the AI reads each agreement's terms, one at a time.
  // The upload itself is already saved, so a busy AI can simply be retried.
  async function onUploaded(uploaded) {
    load();
    setOpenId(uploaded[0].id);
    // Reading pages and removing personal details already happened on the
    // server during the upload; tick those steps off.
    step(1);
    await pause(350);
    step(2);
    await pause(350);
    await readAgreements(uploaded); // agreements and letters alike (Stage 9)
  }

  async function readAgreements(docsToRead) {
    setProgress((p) => ({ ...(p ?? { steps: STEPS_READ, startedAt: Date.now() }), current: 3, state: 'working', message: null, action: null }));
    setReading(new Set(docsToRead.map((d) => d.id)));
    let found = 0;
    const failed = [];
    let problem = null;
    for (const d of docsToRead) {
      try {
        const result = await extractDocumentTerms(tenancy.id, d.id);
        found += result.terms.length;
      } catch (err) {
        problem = err.message;
        failed.push(d);
      }
      setReading((prev) => {
        const next = new Set(prev);
        next.delete(d.id);
        return next;
      });
    }
    load();
    if (failed.length) {
      setProgress((p) => ({
        ...p,
        state: 'error',
        message: problem,
        retry: failed,
      }));
      return;
    }
    step(4);
    await pause(500);
    setProgress((p) => ({
      ...p,
      state: 'done',
      message: docsToRead.every((d) => d.kind === 'LETTER')
        ? `${found} details from your letter are ready to review.`
        : `${found} key terms are ready to review.`,
      reviewId: docsToRead[0].id,
      reviewLabel: docsToRead[0].kind === 'LETTER' ? 'Review letter' : 'Review terms',
    }));
  }

  function askDelete(doc) {
    setNotice(null);
    setDeleteError(null);
    setPendingDelete(doc);
  }

  // Runs only after "Delete" is pressed in the dialog.
  async function confirmDelete() {
    const doc = pendingDelete;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteDocument(tenancy.id, doc.id);
      if (openId === doc.id) setOpenId(null);
      setPendingDelete(null);
      setNotice(`Deleted ${doc.name}`);
      load();
    } catch (err) {
      // Keep the dialog open so they can try again or cancel.
      setDeleteError(err.message || "Couldn't delete it. Try again.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">
            {tenancy ? `${tenancy.nickname} · ${tenancy.postcode}` : ' '}
          </p>
          <h1 className="mt-1 text-3xl font-bold text-slate-900">Your tenancy documents</h1>
          <p className="mt-1 text-slate-600">
            Upload your agreement or a landlord letter. We read each page and keep only the text, with personal details removed.
          </p>
        </div>
        <span className="rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-700 shadow-sm ring-1 ring-slate-200">
          {docs.length} {docs.length === 1 ? 'document' : 'documents'}
        </span>
      </div>

      {tenancy && (
        <UploadCard tenancyId={tenancy.id} onStart={onUploadStart} onFailed={onUploadFailed} onUploaded={onUploaded} />
      )}

      {tenancy && <ForwardCard key={tenancy.id} tenancyId={tenancy.id} />}

      {progress && (
        <AiProgress
          title="Reading your documents"
          steps={progress.steps}
          current={progress.current}
          startedAt={progress.startedAt}
          state={progress.state}
          message={progress.message}
          action={
            progress.state === 'done' && progress.reviewId ? (
              <Link to={`/review?doc=${progress.reviewId}`} className={`${buttonClass} inline-flex items-center gap-2`}>
                {progress.reviewLabel} <ArrowRightIcon className="h-4 w-4" />
              </Link>
            ) : progress.state === 'error' && progress.retry ? (
              <button onClick={() => readAgreements(progress.retry)} className={buttonClass}>Try again</button>
            ) : progress.state !== 'working' ? (
              <button onClick={() => setProgress(null)} className="text-sm text-slate-500 hover:text-slate-800">Dismiss</button>
            ) : null
          }
        />
      )}

      <div className="flex items-start gap-3 rounded-2xl bg-teal-50/60 px-5 py-4 text-sm text-slate-700 ring-1 ring-teal-100">
        <LockIcon className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
        <p>
          <strong className="text-slate-900">What we keep:</strong> only the text of each page. Before it's saved we
          replace your name, the names you list, emails, phone numbers, street addresses, postcodes, sort codes and
          account numbers with placeholders like <Mark>[TENANT_1]</Mark> and <Mark>[BANK]</Mark>. The file itself is
          never stored.
        </p>
      </div>

      {notice && (
        <p role="status" className="rounded-xl bg-teal-50 px-4 py-2 text-sm font-medium text-teal-800 ring-1 ring-teal-100">
          {notice}
        </p>
      )}

      <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            <FileIcon className="h-5 w-5 text-teal-700" /> Stored documents
          </h2>
        </div>
        {state === 'failed' ? (
          <div role="alert" className="space-y-3 px-5 py-8 text-center">
            <p className="text-red-700">Couldn't load your documents.</p>
            <button onClick={load} className={buttonClass}>Try again</button>
          </div>
        ) : docs.length === 0 ? (
          state === 'loading'
            ? <div className="py-2"><PageLoader label="Loading your documents" /></div>
            : <p className="px-5 py-8 text-center text-slate-500">No documents yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {docs.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-4 px-5 py-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-500 ring-1 ring-slate-200">
                  <FileIcon className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  {/* The title opens the pages too, same as "View pages". */}
                  <button
                    onClick={() => setOpenId(openId === d.id ? null : d.id)}
                    aria-expanded={openId === d.id}
                    className="block max-w-full truncate text-left font-medium text-slate-900 hover:text-teal-700 hover:underline"
                  >
                    {d.name}
                  </button>
                  <p className="text-xs text-slate-500">
                    {KIND[d.kind]}{d.fromEmail ? ' (emailed)' : ''} · {d.pageCount} {d.pageCount === 1 ? 'page' : 'pages'} · {longDate(d.receivedAt.slice(0, 10))}
                    {d.textDeleted ? ' · text deleted after 30 days' : ''}
                  </p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${STATUS[d.status].tone}`}>
                  {reading.has(d.id) ? 'Reading…' : STATUS[d.status].label}
                </span>
                <Link to={`/review?doc=${d.id}`} className="text-sm font-semibold text-teal-700 hover:underline">
                  {d.kind === 'LETTER' ? 'Review letter' : 'Review terms'}
                </Link>
                {!d.textDeleted && (
                  <button onClick={() => setOpenId(openId === d.id ? null : d.id)} className="text-sm font-semibold text-teal-700 hover:underline">
                    {openId === d.id ? 'Close' : 'View pages'}
                  </button>
                )}
                <button onClick={() => askDelete(d)} aria-label={`Delete ${d.name}`} className="text-sm text-slate-500 hover:text-red-700">
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {openId && tenancy && <PageViewer key={openId} tenancyId={tenancy.id} documentId={openId} />}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete this document?"
        message={
          pendingDelete && (
            <>
              <strong className="font-semibold text-slate-800">{pendingDelete.name}</strong> and its{' '}
              {pendingDelete.pageCount} {pendingDelete.pageCount === 1 ? 'page' : 'pages'} of text will be deleted.
              This can't be undone.
            </>
          )
        }
        confirmLabel="Delete document"
        busy={deleting}
        error={deleteError}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <p className="text-xs text-slate-500">
        After a document is uploaded or emailed in, AI reads its key details (rent, deposit, notice, repairs; or a
        letter's dates and new rent) from the cleaned text. Check them on the{' '}
        <Link to="/review" className="font-medium text-teal-700 underline">Review</Link> page before they're used.
        Emailed letters are read within the hour, and their text is deleted after 30 days.
      </p>

      <p className="rounded-2xl bg-white/70 px-5 py-4 text-center text-xs text-slate-500 ring-1 ring-slate-200/70">
        LeaseSync explains your agreement; it isn't legal advice. Get help from{' '}
        <a href={SHELTER} target="_blank" rel="noreferrer" className="font-medium text-teal-700 underline">Shelter</a>{' '}
        or{' '}
        <a href={CITIZENS_ADVICE} target="_blank" rel="noreferrer" className="font-medium text-teal-700 underline">Citizens Advice</a>.
      </p>
    </div>
  );
}

function UploadCard({ tenancyId, onStart, onFailed, onUploaded }) {
  const id = useId();
  const input = useRef(null);
  const [files, setFiles] = useState([]);
  const [kind, setKind] = useState('AGREEMENT');
  const [names, setNames] = useState('');
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null); // { ok, text }

  // Each drop or "Browse" ADDS to the files already chosen (it used to
  // replace them). The same file twice is ignored; files over 10 MB are
  // left out with a message.
  function choose(list) {
    const picked = Array.from(list ?? []);
    setMessage(null);
    const tooBig = picked.filter((f) => f.size > MAX_BYTES);
    const ok = picked.filter((f) => f.size <= MAX_BYTES);
    const sameFile = (a, b) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
    const merged = [...files];
    for (const f of ok) if (!merged.some((m) => sameFile(m, f))) merged.push(f);
    setFiles(merged.slice(0, MAX_FILES));
    if (tooBig.length) {
      setMessage({ ok: false, text: `Left out (over 10 MB): ${tooBig.map((f) => f.name).join(', ')}` });
    } else if (merged.length > MAX_FILES) {
      setMessage({ ok: false, text: `You can choose up to ${MAX_FILES} files at once.` });
    }
    // Clear the picker so choosing the same file again (after removing it) works.
    if (input.current) input.current.value = '';
  }

  const removeFile = (index) => setFiles((prev) => prev.filter((_, i) => i !== index));

  async function onSubmit(e) {
    e.preventDefault();
    if (files.length === 0) {
      setMessage({ ok: false, text: 'Choose a PDF or photos first.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    onStart(kind);
    try {
      const { documents } = await uploadDocument(tenancyId, { files, kind, names });
      const pages = documents.reduce((n, d) => n + d.pageCount, 0);
      setMessage({
        ok: true,
        text: documents.length === 1
          ? `Uploaded: ${pages} pages read.`
          : `Uploaded ${documents.length} documents: ${pages} pages read.`,
      });
      setFiles([]);
      setNames('');
      if (input.current) input.current.value = '';
      onUploaded(documents);
    } catch (err) {
      setMessage({ ok: false, text: err.message });
      onFailed();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
      <label
        htmlFor={`${id}-files`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files); }}
        className={`flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
          dragging ? 'border-teal-600 bg-teal-50' : 'border-slate-300 bg-slate-50/60 hover:bg-slate-50'
        }`}
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-teal-700 text-white">
          <UploadIcon className="h-6 w-6" />
        </span>
        <span className="text-lg font-semibold text-slate-900">Upload your tenancy documents</span>
        <span className="text-sm text-slate-600">Up to 10 PDFs at once (each up to 60 pages), or up to 20 photos of pages. Max 10 MB per file.</span>
        <span className="mt-1 inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white">
          Browse files
        </span>
        <span className="text-xs text-slate-500">or drag and drop them here · PDF, JPEG, PNG</span>
        <input
          ref={input}
          id={`${id}-files`}
          type="file"
          multiple
          accept="application/pdf,image/jpeg,image/png"
          className="sr-only"
          aria-label="Choose files"
          onChange={(e) => choose(e.target.files)}
        />
      </label>

      {files.length > 0 && (
        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-700">
              {files.length} {files.length === 1 ? 'file' : 'files'} chosen
              <span className="font-normal text-slate-500"> · drop or browse to add more</span>
            </p>
            <button type="button" onClick={() => setFiles([])} disabled={busy}
              className="text-sm text-slate-500 hover:text-red-700">
              Clear all
            </button>
          </div>
          <ul className="flex flex-wrap gap-2" data-testid="chosen-files">
            {files.map((f, i) => (
              <li key={`${f.name}-${f.size}-${f.lastModified}`}
                className="flex items-center gap-2 rounded-lg bg-slate-50 py-1.5 pl-3 pr-1.5 text-sm ring-1 ring-slate-200">
                <FileIcon className="h-4 w-4 shrink-0 text-teal-700" />
                <span className="max-w-56 truncate text-slate-800">{f.name}</span>
                <span className="text-xs text-slate-400">{(f.size / 1024).toFixed(0)} KB</span>
                <button type="button" onClick={() => removeFile(i)} disabled={busy}
                  aria-label={`Remove ${f.name}`}
                  className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-700">
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <fieldset disabled={busy} className="mt-4 grid gap-4 sm:grid-cols-[12rem_1fr]">
        <div className="space-y-1">
          <label htmlFor={`${id}-kind`} className="block text-sm font-medium text-slate-700">Document type</label>
          <select id={`${id}-kind`} className={inputClass} value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="AGREEMENT">Tenancy agreement</option>
            <option value="LETTER">Landlord or agent letter</option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`${id}-names`} className="block text-sm font-medium text-slate-700">
            Other names to hide <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <input
            id={`${id}-names`}
            className={inputClass}
            maxLength={600}
            placeholder="Landlord, agent, flatmates, separated by commas"
            value={names}
            onChange={(e) => setNames(e.target.value)}
          />
          <p className="text-xs text-slate-500">Your own name is hidden automatically. These names are used for this upload only and never saved.</p>
        </div>
      </fieldset>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className={buttonClass}>
          {busy ? 'Reading…' : 'Upload and read'}
        </button>
        {message && (
          <p role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? 'text-teal-700' : 'text-red-700'}`}>
            {message.text}
          </p>
        )}
      </div>
    </form>
  );
}

function PageViewer({ tenancyId, documentId }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [n, setN] = useState(1);

  useEffect(() => {
    let current = true;
    getDocument(tenancyId, documentId)
      .then((d) => current && setData(d))
      .catch(() => current && setFailed(true));
    return () => { current = false; };
  }, [tenancyId, documentId]);

  if (failed) return <p role="alert" className="text-red-700">Couldn't load that document.</p>;
  if (!data) return <p className="text-slate-600">Loading pages…</p>;

  const page = data.pages[n - 1];
  const total = data.pages.length;

  return (
    <section className="rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70" aria-label="Page viewer">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
        <p className="min-w-0 truncate font-semibold text-slate-900">{data.document.name}</p>
        <div className="flex items-center gap-2 text-sm">
          <button onClick={() => setN((x) => Math.max(1, x - 1))} disabled={n === 1}
            className="rounded-lg px-2 py-1 ring-1 ring-slate-200 disabled:opacity-40" aria-label="Previous page">‹</button>
          <span aria-live="polite" data-testid="page-counter">Page {n} of {total}</span>
          <button onClick={() => setN((x) => Math.min(total, x + 1))} disabled={n === total}
            className="rounded-lg px-2 py-1 ring-1 ring-slate-200 disabled:opacity-40" aria-label="Next page">›</button>
        </div>
      </div>
      <div className="max-h-128 overflow-y-auto px-5 py-4">
        <p className="whitespace-pre-wrap font-serif text-[15px] leading-7 text-slate-800" data-testid="page-text">
          {page?.text ? highlight(page.text) : <span className="text-slate-400">(No text on this page)</span>}
        </p>
      </div>
    </section>
  );
}

// Shows placeholders like [BANK] as small badges.
function highlight(text) {
  return text.split(/(\[[A-Z]+(?:_\d+)?\])/g).map((part, i) =>
    /^\[[A-Z]+(?:_\d+)?\]$/.test(part) ? <Mark key={i}>{part}</Mark> : part
  );
}

function Mark({ children }) {
  return <mark className="rounded bg-amber-100 px-1 font-sans text-xs font-semibold text-amber-900">{children}</mark>;
}

// Stage 9: the private address to forward landlord or agent emails to.
function ForwardCard({ tenancyId }) {
  const [inbox, setInbox] = useState(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [askNew, setAskNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let latest = true;
    getInbox(tenancyId).then((r) => latest && setInbox(r)).catch(() => latest && setFailed(true));
    return () => { latest = false; };
  }, [tenancyId]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(inbox.address);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  async function replace() {
    setBusy(true);
    setError(null);
    try {
      setInbox(await newInboxAddress(tenancyId));
      setAskNew(false);
    } catch (err) {
      setError(err.message || "Couldn't change it. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (failed || !inbox) return null;
  return (
    <section aria-label="Forward letters" className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
      <h2 className="flex items-center gap-2 font-semibold text-slate-900">
        <ChatIcon className="h-5 w-5 text-teal-700" /> Forward landlord and agent emails
      </h2>
      {inbox.enabled ? (
        <>
          <p className="mt-1 text-sm text-slate-600">
            Forward rent increase notices, inspection or gas safety visits and repair emails to your private address.
            We read them within the hour and add them to Review. PDF attachments are read too.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <code data-testid="inbox-address" className="min-w-0 break-all rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-900 ring-1 ring-slate-200">
              {inbox.address}
            </code>
            <button onClick={copy} className={buttonClass}>{copied ? 'Copied' : 'Copy address'}</button>
            <button onClick={() => setAskNew(true)} className="text-sm text-slate-500 hover:text-slate-900">New address</button>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Keep it private: anything sent to it is added to this tenancy. Only forward made-up letters while LeaseSync is being tested.
          </p>
        </>
      ) : (
        <p className="mt-1 text-sm text-slate-600">
          Email forwarding isn't set up on this server yet. You can still upload letters as PDFs above.
        </p>
      )}
      <ConfirmDialog
        open={askNew}
        tone="primary"
        title="Get a new forwarding address?"
        message="Emails sent to your current address will be ignored from now on. Letters already received stay."
        confirmLabel="New address"
        busy={busy}
        error={error}
        onConfirm={replace}
        onCancel={() => setAskNew(false)}
      />
    </section>
  );
}
