import { useEffect, useState } from 'react';

// A friendly progress card for slow work (uploading, AI reading):
// a list of steps that tick off, a spinner on the current one, a seconds
// counter, and reassuring hints while the AI takes its time.
//
// <AiProgress title="Reading your agreement" steps={['Uploading', …]}
//   current={2} startedAt={Date.now()} state="working" | "done" | "error"
//   message="…" action={<button…/>} />

const HINTS = [
  [8, 'Reading every clause carefully…'],
  [18, 'Still working. Long agreements take a little longer.'],
  [35, "Google's AI can be busy at times. If so, this can take up to a minute or two…"],
  [70, 'Almost there. Thanks for waiting.'],
];

export default function AiProgress({ title, steps, current, startedAt, state = 'working', message, action }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (state !== 'working') return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [state]);

  const seconds = Math.max(0, Math.round((now - startedAt) / 1000));
  const hint = state === 'working' ? [...HINTS].reverse().find(([s]) => seconds >= s)?.[1] : null;
  const pct = state === 'done' ? 100 : Math.min(95, Math.round(((current + 0.5) / steps.length) * 100));

  const headline = { working: title, done: 'All done', error: 'Something needs your attention' }[state];

  return (
    <section
      aria-label="Progress"
      className={`overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ${
        state === 'error' ? 'ring-amber-200' : state === 'done' ? 'ring-teal-200' : 'ring-slate-200/70'
      }`}
    >
      <div className="flex items-center gap-4 px-5 pt-5">
        <span className="relative flex h-12 w-12 shrink-0 items-center justify-center">
          {state === 'working' && (
            <>
              <span className="absolute inset-0 rounded-full bg-teal-100 motion-safe:animate-ping" aria-hidden="true" />
              <span className="absolute inset-0 rounded-full border-4 border-teal-100 border-t-teal-600 motion-safe:animate-spin" aria-hidden="true" />
            </>
          )}
          {state === 'done' && <span className="flex h-12 w-12 items-center justify-center rounded-full bg-teal-600 text-white"><Tick className="h-6 w-6" /></span>}
          {state === 'error' && <span className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-xl font-bold text-amber-700">!</span>}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-slate-900">{headline}</p>
          <p className="text-sm text-slate-500" aria-live="polite" data-testid="progress-message">
            {state === 'working' ? `${steps[current]}… · ${seconds}s` : message}
          </p>
        </div>
      </div>

      <div className="mx-5 mt-4 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
        <div
          className={`h-full rounded-full transition-all duration-700 ${state === 'error' ? 'bg-amber-400' : 'bg-teal-600'}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <ol className="space-y-2 px-5 py-4">
        {steps.map((label, i) => {
          const done = state === 'done' || i < current;
          const active = state !== 'done' && i === current;
          return (
            <li key={label} className="flex items-center gap-3 text-sm">
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                  done ? 'bg-teal-600 text-white'
                    : active && state === 'error' ? 'bg-amber-100 text-amber-700'
                      : active ? 'bg-teal-50 ring-2 ring-teal-500' : 'bg-slate-100 text-slate-400'
                }`}
                aria-hidden="true"
              >
                {done ? <Tick className="h-3.5 w-3.5" />
                  : active && state === 'error' ? '!'
                    : active ? <span className="h-2 w-2 rounded-full bg-teal-600 motion-safe:animate-pulse" /> : i + 1}
              </span>
              <span className={done ? 'text-slate-700' : active ? 'font-semibold text-slate-900' : 'text-slate-400'}>
                {label}
                <span className="sr-only">{done ? ' (done)' : active ? ' (in progress)' : ' (waiting)'}</span>
              </span>
            </li>
          );
        })}
      </ol>

      {(hint || action) && (
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
          {hint && <p className="flex-1 text-sm text-slate-600">{hint}</p>}
          {action}
        </div>
      )}
    </section>
  );
}

function Tick({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}
