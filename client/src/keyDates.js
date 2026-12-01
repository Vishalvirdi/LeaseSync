// Labels and colours for each kind of date, shared by Home and Calendar.
export const KINDS = {
  RENT_DUE: {
    label: 'Rent', filter: 'rent',
    chip: 'bg-teal-700 text-white', badge: 'bg-teal-50 text-teal-800', dot: 'bg-teal-600',
  },
  INSPECTION: {
    label: 'Inspection', filter: 'inspections',
    chip: 'bg-sky-100 text-sky-900 ring-1 ring-sky-200', badge: 'bg-sky-50 text-sky-800', dot: 'bg-sky-500',
  },
  GAS_SAFETY: {
    label: 'Gas safety', filter: 'safety',
    chip: 'bg-emerald-900 text-white', badge: 'bg-emerald-50 text-emerald-800', dot: 'bg-emerald-800',
  },
  NOTICE_BY: {
    label: 'Notice deadline', filter: 'notices',
    chip: 'bg-amber-100 text-amber-900 ring-1 ring-amber-200', badge: 'bg-amber-50 text-amber-800', dot: 'bg-amber-500',
  },
  RENT_INCREASE_EARLIEST: {
    label: 'Rent increase', filter: 'notices',
    chip: 'bg-orange-100 text-orange-900 ring-1 ring-orange-200', badge: 'bg-orange-50 text-orange-800', dot: 'bg-orange-500',
  },
  OTHER: {
    label: 'Other', filter: 'other',
    chip: 'bg-slate-200 text-slate-800', badge: 'bg-slate-100 text-slate-700', dot: 'bg-slate-400',
  },
};

// Kinds the user can add by hand (rent is worked out automatically).
export const ADDABLE_KINDS = ['INSPECTION', 'GAS_SAFETY', 'NOTICE_BY', 'RENT_INCREASE_EARLIEST', 'OTHER'];

export const FILTERS = [
  { id: 'all', label: 'All dates' },
  { id: 'rent', label: 'Rent' },
  { id: 'inspections', label: 'Inspections' },
  { id: 'safety', label: 'Safety' },
  { id: 'notices', label: 'Notices' },
  { id: 'other', label: 'Other' },
];

export const money = (pence) =>
  new Intl.NumberFormat('en-GB', {
    style: 'currency', currency: 'GBP', minimumFractionDigits: pence % 100 ? 2 : 0,
  }).format(pence / 100);

// 'YYYY-MM-DD' → '1 Dec 2026', read as a calendar date (never time-zone shifted).
export const longDate = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
export const weekday = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
