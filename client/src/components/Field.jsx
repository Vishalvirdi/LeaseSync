// A labelled form field with an optional error message underneath.
export default function Field({ label, error, children }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      {children}
      {error && <span className="block text-sm text-red-700">{error}</span>}
    </label>
  );
}

export const inputClass =
  'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900 ' +
  'focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20';

export const buttonClass =
  'rounded-md bg-emerald-700 px-4 py-2 font-medium text-white hover:bg-emerald-800 ' +
  'disabled:opacity-60';
