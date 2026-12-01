// Rent dates: plain functions with tests (tests/rules.spec.js).
// Dates go in and out as 'YYYY-MM-DD' strings. All maths uses UTC midnights,
// so the server's own time zone can never shift a date by a day.

const DAY_MS = 24 * 60 * 60 * 1000;

const toTime = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const toIso = (time) => new Date(time).toISOString().slice(0, 10);
const daysInMonth = (year, month0) => new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
// ISO weekday: Monday = 1 … Sunday = 7 (matches rentDueDay for weekly rent).
const isoWeekday = (time) => ((new Date(time).getUTCDay() + 6) % 7) + 1;

// Today's date in the UK, whatever time zone the server runs in.
export function todayInUK(now = new Date()) {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(now);
}

// Whole days from `from` to `to` (both YYYY-MM-DD). Negative if `to` is earlier.
export function daysBetween(from, to) {
  return Math.round((toTime(to) - toTime(from)) / DAY_MS);
}

/**
 * The next `count` rent due dates on or after `from`, never before the
 * tenancy start date.
 * - MONTHLY: rentDueDay is the day of the month (1–31). In shorter months a
 *   due day of 29–31 falls on the last day (31st → 28 Feb, or 29 Feb in a
 *   leap year).
 * - WEEKLY: rentDueDay is the weekday, Monday = 1 … Sunday = 7.
 */
export function rentDueDates({ startDate, rentFrequency, rentDueDay }, from, count = 3) {
  const first = Math.max(toTime(startDate), toTime(from));
  const dates = [];

  if (rentFrequency === 'WEEKLY') {
    let t = first;
    while (isoWeekday(t) !== rentDueDay) t += DAY_MS;
    for (let i = 0; i < count; i++) dates.push(toIso(t + i * 7 * DAY_MS));
    return dates;
  }

  const start = new Date(first);
  let year = start.getUTCFullYear();
  let month = start.getUTCMonth();
  while (dates.length < count) {
    const day = Math.min(rentDueDay, daysInMonth(year, month));
    const t = Date.UTC(year, month, day);
    if (t >= first) dates.push(toIso(t));
    month += 1;
    if (month === 12) {
      month = 0;
      year += 1;
    }
  }
  return dates;
}

/**
 * All rent due dates from `from` to `to` (inclusive), for a calendar view.
 */
export function rentDueDatesBetween(tenancy, from, to) {
  if (to < from) return [];
  const days = daysBetween(from, to) + 1;
  const most = tenancy.rentFrequency === 'WEEKLY' ? Math.ceil(days / 7) + 1 : Math.ceil(days / 28) + 1;
  return rentDueDates(tenancy, from, most).filter((d) => d <= to);
}

const ICAL_WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

/**
 * The iCalendar repeat rule (RRULE) for the rent, so calendar apps show every
 * rent day from one event.
 * - Weekly: FREQ=WEEKLY;BYDAY=FR
 * - Monthly, day 1–28: FREQ=MONTHLY;BYMONTHDAY=15
 * - Monthly, day 29–31: "the last of days 28..N that exists this month", so
 *   rent on the 31st falls on 30 Apr and 28/29 Feb, matching rentDueDates().
 *   (A plain BYMONTHDAY=31 would skip short months entirely.)
 */
export function rentRecurrenceRule({ rentFrequency, rentDueDay }) {
  if (rentFrequency === 'WEEKLY') return `FREQ=WEEKLY;BYDAY=${ICAL_WEEKDAYS[rentDueDay - 1]}`;
  if (rentDueDay <= 28) return `FREQ=MONTHLY;BYMONTHDAY=${rentDueDay}`;
  const days = [];
  for (let d = 28; d <= rentDueDay; d++) days.push(d);
  return `FREQ=MONTHLY;BYMONTHDAY=${days.join(',')};BYSETPOS=-1`;
}
