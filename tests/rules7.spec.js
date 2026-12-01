// Stage 7 logic tests: the rules in server/src/rules/ (plain code, no AI).
import { test, expect } from '@playwright/test';
import { addDays, addMonths } from '../server/src/rules/dates.js';
import { noticeToLeaveBy } from '../server/src/rules/notice.js';
import { checkRentIncreaseLetter, earliestNextRentIncrease } from '../server/src/rules/rentIncrease.js';
import { nextGasSafetyCheck } from '../server/src/rules/gasSafety.js';
import { outdatedClauseFlags } from '../server/src/rules/clauses.js';
import { RULES_LABEL } from '../server/src/rules/sources.js';

const codes = (r) => r.flags.map((f) => f.code);

// ---- Month arithmetic ----
test('Logic 1: a month after 31 Jan is 28 Feb', () => {
  expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
});
test('Logic 2: in a leap year it is 29 Feb', () => {
  expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
});
test('Logic 3: going back from 31 Mar lands on the last day of Feb', () => {
  expect(addMonths('2027-03-31', -1)).toBe('2027-02-28');
  expect(addMonths('2028-03-31', -1)).toBe('2028-02-29');
});
test('Logic 4: months roll over the year, both ways', () => {
  expect(addMonths('2026-12-15', 2)).toBe('2027-02-15');
  expect(addMonths('2027-01-15', -2)).toBe('2026-11-15');
});
test('Logic 5: 12 months after 29 Feb (leap) is 28 Feb', () => {
  expect(addMonths('2028-02-29', 12)).toBe('2029-02-28');
});

// ---- Notice to leave ----
test('Logic 6: to leave on 31 March, give notice by 31 January', () => {
  const r = noticeToLeaveBy('2027-03-31');
  expect(r.date).toBe('2027-01-31');
  expect(r.explanation).toContain('31 January 2027');
  expect(r.rules).toBe(RULES_LABEL);
  expect(r.source.url).toMatch(/^https:\/\/england\.shelter\.org\.uk\//);
});
test('Logic 7: to leave on 30 April, give notice by 28 Feb (29 in a leap year)', () => {
  expect(noticeToLeaveBy('2027-04-30').date).toBe('2027-02-28');
  expect(noticeToLeaveBy('2028-04-30').date).toBe('2028-02-29');
});
test('Logic 8: notice to leave across the new year', () => {
  expect(noticeToLeaveBy('2027-01-15').date).toBe('2026-11-15');
});

// ---- The UK clock change can't shift a date ----
test('Logic 9: dates around the clock change (28 Mar and 31 Oct 2027) stay exact', () => {
  expect(addDays('2027-03-27', 2)).toBe('2027-03-29'); // clocks go forward 28 Mar
  expect(addDays('2027-10-30', 2)).toBe('2027-11-01'); // clocks go back 31 Oct
  expect(noticeToLeaveBy('2027-10-31').date).toBe('2027-08-31');
  expect(earliestNextRentIncrease('2027-03-28').date).toBe('2028-03-28');
});

// ---- Earliest next rent increase ----
test('Logic 10: the earliest next rent increase is 12 months later', () => {
  const r = earliestNextRentIncrease('2026-06-01', { isStart: true });
  expect(r.date).toBe('2027-06-01');
  expect(r.explanation).toContain('12 months after your tenancy started');
  expect(earliestNextRentIncrease('2028-02-29').date).toBe('2029-02-28');
});

// ---- Rent increase notices: weeks of notice ----
test("Logic 11: 7 weeks' notice is flagged as too short", () => {
  const r = checkRentIncreaseLetter({ letterDate: '2027-01-01', newRentFrom: addDays('2027-01-01', 49), lastIncrease: '2025-06-01' });
  expect(codes(r)).toEqual(['NOTICE_TOO_SHORT']);
  expect(r.ok).toBe(false);
});
test("Logic 12: 9 weeks' notice is fine", () => {
  const r = checkRentIncreaseLetter({ letterDate: '2027-01-01', newRentFrom: addDays('2027-01-01', 63), lastIncrease: '2025-06-01' });
  expect(r.ok).toBe(true);
});
test("Logic 13: exactly 2 calendar months' notice is fine; a day less is not", () => {
  expect(checkRentIncreaseLetter({ letterDate: '2027-01-31', newRentFrom: '2027-03-31', lastIncrease: '2025-06-01' }).ok).toBe(true);
  expect(codes(checkRentIncreaseLetter({ letterDate: '2027-01-31', newRentFrom: '2027-03-30', lastIncrease: '2025-06-01' })))
    .toEqual(['NOTICE_TOO_SHORT']);
});

// ---- Rent increase notices: months since the last increase ----
test('Logic 14: increases 11 months apart are flagged', () => {
  const r = checkRentIncreaseLetter({ letterDate: '2026-02-01', newRentFrom: '2026-05-01', lastIncrease: '2025-06-01' });
  expect(codes(r)).toEqual(['TOO_SOON']);
  expect(r.earliestAllowed).toBe('2026-06-01');
});
test('Logic 15: increases 13 months apart are fine', () => {
  expect(checkRentIncreaseLetter({ letterDate: '2026-04-01', newRentFrom: '2026-07-01', lastIncrease: '2025-06-01' }).ok).toBe(true);
});
test('Logic 16: exactly 12 months apart is fine', () => {
  expect(checkRentIncreaseLetter({ letterDate: '2026-03-01', newRentFrom: '2026-06-01', lastIncrease: '2025-06-01' }).ok).toBe(true);
});
test('Logic 17: both problems at once are both flagged', () => {
  const r = checkRentIncreaseLetter({ letterDate: '2026-04-01', newRentFrom: '2026-05-01', lastIncrease: '2025-06-01' });
  expect(codes(r)).toEqual(['NOTICE_TOO_SHORT', 'TOO_SOON']);
  expect(r.earliestAllowed).toBe('2026-06-01');
  expect(r.explanation).toContain('may not follow the rules');
});

// ---- Gas safety ----
test('Logic 18: the next gas safety check is 12 months after the last', () => {
  const r = nextGasSafetyCheck('2026-12-14');
  expect(r.date).toBe('2027-12-14');
  expect(r.source.url).toMatch(/gov\.uk/);
  expect(nextGasSafetyCheck('2028-02-29').date).toBe('2029-02-28');
});

// ---- Clauses that may no longer apply ----
const term = (key, value, quote = `Quote for ${key} here.`, page = 2) => ({ key, value, quote, page });

test('Logic 19: fixed term, break clause and rent review clauses are flagged with their quote', () => {
  const flags = outdatedClauseFlags([term('fixedTerm', true), term('breakClause', true), term('rentReview', true)]);
  expect(flags.map((f) => f.kind)).toEqual(['FIXED_TERM', 'BREAK_CLAUSE', 'RENT_REVIEW']);
  for (const f of flags) {
    expect(f.title).toMatch(/may no longer apply/);
    expect(f.quote).toMatch(/^Quote for/);
    expect(f.rules).toBe(RULES_LABEL);
    expect(f.source.url).toMatch(/shelter/);
  }
});
test('Logic 20: nothing is flagged when the clauses are absent or answered "no"', () => {
  expect(outdatedClauseFlags([])).toEqual([]);
  expect(outdatedClauseFlags([term('fixedTerm', false), term('pets', 'No pets.'), term('rentPence', 115000)])).toEqual([]);
});
