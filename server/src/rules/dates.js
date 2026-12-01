// Calendar-date helpers for the rules. Dates are 'YYYY-MM-DD' strings and all
// maths is done on UTC midnights, so time zones and the UK clock changes can
// never move a date by a day. Tested in tests/rules7.spec.js.

const toParts = (iso) => iso.split('-').map(Number);
const pad = (n) => String(n).padStart(2, '0');
const daysInMonth = (year, month1) => new Date(Date.UTC(year, month1, 0)).getUTCDate();

/**
 * Adds (or, with a negative n, subtracts) whole calendar months. If the day
 * doesn't exist in the target month it becomes that month's last day:
 * 31 Jan + 1 month = 28 Feb (29 in a leap year); 31 Mar - 1 month = 28/29 Feb.
 */
export function addMonths(iso, n) {
  const [y, m, d] = toParts(iso);
  const total = y * 12 + (m - 1) + n;
  const year = Math.floor(total / 12);
  const month1 = (total % 12) + 1;
  const day = Math.min(d, daysInMonth(year, month1));
  return `${year}-${pad(month1)}-${pad(day)}`;
}

export function addDays(iso, n) {
  const [y, m, d] = toParts(iso);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

// '2027-03-31' → '31 March 2027' (for explanations).
export function longDate(iso) {
  const [y, m, d] = toParts(iso);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export const isIsoDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
