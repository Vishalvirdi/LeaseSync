import { useEffect, useState } from 'react';

// How long loaders stay on screen at least, in milliseconds. Change them here.
// (Tests build with both set to 0 so they don't wait; see playwright.config.js.)
const envMs = (value, fallback) => {
  const n = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(n) ? n : fallback;
};
export const PAGE_LOADER_MS = envMs(import.meta.env.VITE_PAGE_LOADER_MS, 500); // switching tabs
export const SWITCH_LOADER_MS = envMs(import.meta.env.VITE_SWITCH_LOADER_MS, 500); // switching agreement

// A centred loading spinner. `fullScreen` fills the whole window (used before
// the app layout exists); otherwise it fills the page area.
export default function PageLoader({ label = 'Loading', fullScreen = false }) {
  return (
    <div
      aria-live="polite"
      aria-busy="true"
      data-testid="page-loader"
      className={`flex w-full flex-col items-center justify-center gap-5 ${fullScreen ? 'min-h-dvh bg-[#F4F7FB]' : 'min-h-[60vh]'}`}
    >
      <div className="relative h-16 w-16" aria-hidden="true">
        <span className="absolute inset-0 rounded-full bg-teal-100 motion-safe:animate-ping" />
        <span className="absolute inset-0 rounded-full border-4 border-teal-100 border-t-teal-600 motion-safe:animate-spin" />
        <img
          src="/leasesync-logo/leasesync-icon.svg"
          alt=""
          className="absolute inset-0 m-auto h-7 w-7 rounded-lg"
        />
      </div>
      <p className="flex items-center gap-1 text-sm font-medium text-slate-600">
        {label}
        <span className="flex gap-0.5" aria-hidden="true">
          <span className="h-1 w-1 rounded-full bg-slate-400 motion-safe:animate-bounce [animation-delay:-0.3s]" />
          <span className="h-1 w-1 rounded-full bg-slate-400 motion-safe:animate-bounce [animation-delay:-0.15s]" />
          <span className="h-1 w-1 rounded-full bg-slate-400 motion-safe:animate-bounce" />
        </span>
      </p>
    </div>
  );
}

// True until `ms` milliseconds have passed since `key` last changed (and
// while `loading` is still true). Keeps a loader up for a minimum time.
export function useMinimumLoading(loading, ms, key) {
  const [waited, setWaited] = useState(ms <= 0);
  useEffect(() => {
    if (ms <= 0) {
      setWaited(true);
      return undefined;
    }
    setWaited(false);
    const t = setTimeout(() => setWaited(true), ms);
    return () => clearTimeout(t);
  }, [key, ms]);
  return loading || !waited;
}
