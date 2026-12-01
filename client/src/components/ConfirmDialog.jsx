import { useEffect, useId, useRef } from 'react';

// A centred "are you sure?" box, used instead of the browser's window.confirm.
// Built on <dialog>, so the browser handles centring, the dimmed background,
// keeping keyboard focus inside, and closing with Esc.
//
// <ConfirmDialog open title="Delete…?" message="…" confirmLabel="Delete"
//   busy={deleting} error={errorText} onConfirm={…} onCancel={…} />
export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger', // 'danger' (red) | 'primary' (teal)
  busy = false,
  error = null,
  onConfirm,
  onCancel,
}) {
  const ref = useRef(null);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Esc: ask the parent to close (unless we're mid-delete).
  function onDialogCancel(e) {
    e.preventDefault();
    if (!busy) onCancel();
  }

  // A click on the dimmed area outside the box closes it.
  function onDialogClick(e) {
    if (e.target === ref.current && !busy) onCancel();
  }

  const danger = tone === 'danger';

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-message`}
      onCancel={onDialogCancel}
      onClick={onDialogClick}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-transparent p-0 backdrop:bg-slate-900/50 backdrop:backdrop-blur-[2px] open:animate-[dialog-in_150ms_ease-out]"
    >
      {open && (
        <div className="overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-900/10">
          <div className="flex gap-4 px-6 pt-6">
            <span
              aria-hidden="true"
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
                danger ? 'bg-red-50 text-red-600 ring-8 ring-red-50/60' : 'bg-teal-50 text-teal-700 ring-8 ring-teal-50/60'
              }`}
            >
              {danger ? <TrashIcon /> : <InfoIcon />}
            </span>
            <div className="min-w-0 pt-1">
              <h2 id={`${id}-title`} className="text-lg font-semibold text-slate-900">{title}</h2>
              <div id={`${id}-message`} className="mt-1.5 text-sm leading-6 text-slate-600">{message}</div>
            </div>
          </div>

          {error && (
            <p role="alert" className="mx-6 mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
          )}

          <div className="mt-6 flex flex-col-reverse gap-2 bg-slate-50 px-6 py-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              autoFocus
              onClick={onCancel}
              disabled={busy}
              className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={busy}
              className={`rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-sm disabled:opacity-60 ${
                danger ? 'bg-red-600 hover:bg-red-700' : 'bg-teal-700 hover:bg-teal-800'
              }`}
            >
              {busy ? 'Please wait…' : confirmLabel}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

const iconProps = {
  viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2,
  strokeLinecap: 'round', strokeLinejoin: 'round', className: 'h-5 w-5',
};
function TrashIcon() {
  return (
    <svg {...iconProps}>
      <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}
function InfoIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4M12 8h.01" />
    </svg>
  );
}
