import { addMonths, longDate } from './dates.js';
import { RULES_LABEL, SOURCES } from './sources.js';

// From 1 May 2026 in England, rent can usually go up only once a year, with
// at least 2 months' notice given on the official form.

/** 12 months after the last increase (or the start, if there hasn't been one). */
export function earliestNextRentIncrease(lastIncreaseOrStart, { isStart = false } = {}) {
  const date = addMonths(lastIncreaseOrStart, 12);
  return {
    date,
    explanation:
      `Rent can usually go up only once a year, so the earliest next increase is ${longDate(date)}, ` +
      `12 months after ${isStart ? 'your tenancy started' : 'the last increase'}. ` +
      "Your landlord must also give at least 2 months' notice on the official form.",
    source: SOURCES.privateRenting,
    rules: RULES_LABEL,
  };
}

/**
 * Checks a rent increase notice.
 * @param {{ letterDate: string, newRentFrom: string, lastIncrease: string }} input
 *   lastIncrease: the last increase, or the tenancy start if there hasn't been one.
 * @returns {{ ok: boolean, flags: { code: string, message: string }[],
 *   earliestAllowed: string, explanation: string, source, rules }}
 */
export function checkRentIncreaseLetter({ letterDate, newRentFrom, lastIncrease }) {
  const flags = [];

  // At least 2 calendar months between the notice and the new rent.
  const noticeEnds = addMonths(letterDate, 2);
  if (newRentFrom < noticeEnds) {
    flags.push({
      code: 'NOTICE_TOO_SHORT',
      message:
        `The new rent starts on ${longDate(newRentFrom)}, less than 2 months after the notice ` +
        `(${longDate(letterDate)}). With 2 months' notice it could start ${longDate(noticeEnds)} at the earliest.`,
    });
  }

  // At least 12 months since the last increase.
  const yearAfter = addMonths(lastIncrease, 12);
  if (newRentFrom < yearAfter) {
    flags.push({
      code: 'TOO_SOON',
      message:
        `The new rent starts less than 12 months after the last increase (${longDate(lastIncrease)}). ` +
        `Rent can usually go up only once a year, so not before ${longDate(yearAfter)}.`,
    });
  }

  const earliestAllowed = noticeEnds > yearAfter ? noticeEnds : yearAfter;
  return {
    ok: flags.length === 0,
    flags,
    earliestAllowed,
    explanation: flags.length
      ? 'This notice may not follow the rules. You may be able to challenge it: get advice before paying the new amount.'
      : "The dates look right: at least 2 months' notice, and at least 12 months since the last increase. " +
        'Also check it is on the official form.',
    source: SOURCES.privateRenting,
    rules: RULES_LABEL,
  };
}

// Flag kinds a rent increase LETTER can raise (Stage 9). Every other Flag
// kind is a clause in the agreement that may no longer apply.
export const LETTER_FLAG_KINDS = ['NOTICE_TOO_SHORT', 'TOO_SOON'];
