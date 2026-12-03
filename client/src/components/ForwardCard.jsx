import { useEffect, useState } from 'react';
import { getInbox, newInboxAddress } from '../api.js';
import ConfirmDialog from './ConfirmDialog.jsx';
import { buttonClass } from './Field.jsx';
import { ChatIcon } from './icons.jsx';

// Stage 9: a tenancy's private forwarding address (Copy, New address).
// Used on Documents and Settings.
export default function ForwardCard({ tenancyId }) {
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
