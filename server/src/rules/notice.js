import { addMonths, longDate } from './dates.js';
import { RULES_LABEL, SOURCES } from './sources.js';

// From 1 May 2026, tenants in England usually give at least 2 months' notice
// to leave. To leave on a date, the notice must arrive at least 2 calendar
// months before it.

/**
 * The latest date to give notice to leave on `moveOutDate`.
 * 31 Mar → 31 Jan. 30 Apr → 28 Feb (or 29 in a leap year): the day doesn't
 * exist, so the month's last day is used, which still gives 2 full months.
 */
export function noticeToLeaveBy(moveOutDate) {
  const date = addMonths(moveOutDate, -2);
  return {
    date,
    explanation:
      `You usually need to give at least 2 months' notice. To leave on ${longDate(moveOutDate)}, ` +
      `give your landlord written notice by ${longDate(date)}.`,
    source: SOURCES.privateRenting,
    rules: RULES_LABEL,
  };
}
