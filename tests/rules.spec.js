// Logic tests for the rent date rules (server/src/rules/rent.js).
import { test, expect } from '@playwright/test';
import {
  daysBetween, rentDueDates, rentDueDatesBetween, rentRecurrenceRule, todayInUK,
} from '../server/src/rules/rent.js';
import { buildCalendar, escapeText, foldLine } from '../server/src/lib/ics.js';

const monthly = (rentDueDay, startDate = '2026-01-01') => ({
  startDate, rentFrequency: 'MONTHLY', rentDueDay,
});

test('Logic: rent due on the 31st falls on 28 Feb (29 Feb in a leap year)', () => {
  expect(rentDueDates(monthly(31), '2027-02-01', 2)).toEqual(['2027-02-28', '2027-03-31']);
  expect(rentDueDates(monthly(31), '2028-02-01', 1)).toEqual(['2028-02-29']);
  expect(rentDueDates(monthly(30), '2027-02-01', 1)).toEqual(['2027-02-28']);
});

test('Logic: rent due today counts; past days roll to next month', () => {
  expect(rentDueDates(monthly(1), '2026-12-01', 1)).toEqual(['2026-12-01']);
  expect(rentDueDates(monthly(1), '2026-12-02', 1)).toEqual(['2027-01-01']);
  expect(rentDueDates(monthly(15), '2026-12-20', 2)).toEqual(['2027-01-15', '2027-02-15']);
});

test('Logic: no rent dates before the tenancy starts', () => {
  expect(rentDueDates(monthly(1, '2027-03-15'), '2026-12-01', 2)).toEqual(['2027-04-01', '2027-05-01']);
});

test('Logic: weekly rent uses the weekday (Mon = 1 … Sun = 7)', () => {
  const weekly = (day) => ({ startDate: '2026-01-01', rentFrequency: 'WEEKLY', rentDueDay: day });
  // 1 Dec 2026 is a Tuesday.
  expect(rentDueDates(weekly(2), '2026-12-01', 2)).toEqual(['2026-12-01', '2026-12-08']);
  expect(rentDueDates(weekly(5), '2026-12-01', 2)).toEqual(['2026-12-04', '2026-12-11']);
  expect(rentDueDates(weekly(1), '2026-12-01', 1)).toEqual(['2026-12-07']);
});

test('Logic: rent dates in a calendar range', () => {
  // December 2026 grid: Mon 30 Nov to Sun 10 Jan.
  expect(rentDueDatesBetween(monthly(1), '2026-11-30', '2027-01-10')).toEqual(['2026-12-01', '2027-01-01']);
  expect(rentDueDatesBetween(monthly(31), '2027-02-01', '2027-02-28')).toEqual(['2027-02-28']);
  const weekly = { startDate: '2026-01-01', rentFrequency: 'WEEKLY', rentDueDay: 1 };
  expect(rentDueDatesBetween(weekly, '2026-11-30', '2027-01-10')).toHaveLength(6);
  expect(rentDueDatesBetween(monthly(1), '2027-01-02', '2027-01-01')).toEqual([]);
});

test('Logic: calendar repeat rule matches the rent rule, even for the 29th–31st', () => {
  expect(rentRecurrenceRule({ rentFrequency: 'MONTHLY', rentDueDay: 1 })).toBe('FREQ=MONTHLY;BYMONTHDAY=1');
  expect(rentRecurrenceRule({ rentFrequency: 'MONTHLY', rentDueDay: 28 })).toBe('FREQ=MONTHLY;BYMONTHDAY=28');
  // "Last of 28..31 that exists" = the 31st, or 30th, or 28/29 Feb.
  expect(rentRecurrenceRule({ rentFrequency: 'MONTHLY', rentDueDay: 31 }))
    .toBe('FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
  expect(rentRecurrenceRule({ rentFrequency: 'MONTHLY', rentDueDay: 30 }))
    .toBe('FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1');
  expect(rentRecurrenceRule({ rentFrequency: 'WEEKLY', rentDueDay: 1 })).toBe('FREQ=WEEKLY;BYDAY=MO');
  expect(rentRecurrenceRule({ rentFrequency: 'WEEKLY', rentDueDay: 7 })).toBe('FREQ=WEEKLY;BYDAY=SU');
});

test('Logic: .ics files escape text, fold long lines and use CRLF', () => {
  expect(escapeText('Rent, due; now\\then\nnext')).toBe('Rent\\, due\\; now\\\\then\\nnext');
  const folded = foldLine(`DESCRIPTION:${'£'.repeat(60)}`);
  for (const line of folded.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
  expect(folded.replace(/\r\n /g, '')).toBe(`DESCRIPTION:${'£'.repeat(60)}`); // nothing lost or split

  const ics = buildCalendar({
    name: 'LeaseSync · Flat 2',
    now: new Date('2026-12-01T12:00:00Z'),
    events: [{ uid: 'r@leasesync', date: '2026-12-31', title: 'Rent', rrule: 'FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1' }],
  });
  expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
  expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  expect(ics).not.toMatch(/[^\r]\n/); // every newline is CRLF
  expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\n');
  expect(ics).toContain('DTEND;VALUE=DATE:20270101\r\n'); // all-day: ends next day, across the year
  expect(ics).toContain('DTSTAMP:20261201T120000Z\r\n');
});

test('Logic: days between dates and UK "today" across midnight and the clocks', () => {
  expect(daysBetween('2026-12-01', '2027-01-01')).toBe(31);
  expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2); // clocks go forward 28 Mar
  // 23:30 UTC on 30 June is 00:30 on 1 July in the UK (BST).
  expect(todayInUK(new Date('2026-06-30T23:30:00Z'))).toBe('2026-07-01');
  // In winter the UK is on UTC.
  expect(todayInUK(new Date('2026-12-31T23:30:00Z'))).toBe('2026-12-31');
});
