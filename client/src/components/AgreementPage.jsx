import { useMemo } from 'react';

// One page of an agreement with a quote highlighted. Used by Review (the
// page a term came from) and Ask (the page a citation points to).
export default function AgreementPage({ pages, pageNumber, quote, caption, action }) {
  const page = pages?.find((p) => p.number === pageNumber);
  const parts = useMemo(() => splitOnQuote(page?.text ?? '', quote ?? ''), [page, quote]);
  if (!page) return null;
  return (
    <section aria-label="Agreement page" className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
        <p className="font-semibold text-slate-900">Page {page.number} of {pages.length}</p>
        {caption && <span className="truncate text-xs text-slate-500">{caption}</span>}
        {action}
      </div>
      <p className="max-h-128 overflow-y-auto whitespace-pre-wrap px-5 py-4 font-serif text-[15px] leading-7 text-slate-800" data-testid="review-page">
        {parts.before}
        {parts.match && <mark className="rounded bg-teal-100 px-0.5 text-teal-950 ring-1 ring-teal-300">{parts.match}</mark>}
        {parts.after}
      </p>
    </section>
  );
}

// Finds the quote in the page text, ignoring case and spacing differences.
function splitOnQuote(text, quote) {
  const words = quote.trim().replace(/^["'“”‘’]+|["'“”‘’.,;:]+$/g, '').split(/\s+/).filter(Boolean);
  if (!words.length) return { before: text, match: '', after: '' };
  const pattern = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  const m = new RegExp(pattern, 'i').exec(text);
  if (!m) return { before: text, match: '', after: '' };
  return { before: text.slice(0, m.index), match: m[0], after: text.slice(m.index + m[0].length) };
}
