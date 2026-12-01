// Logic tests for the rent date rules (server/src/rules/rent.js).
import { test, expect } from '@playwright/test';
import { daysBetween, rentDueDates, todayInUK } from '../server/src/rules/rent.js';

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

test('Logic: days between dates and UK "today" across midnight and the clocks', () => {
  expect(daysBetween('2026-12-01', '2027-01-01')).toBe(31);
  expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2); // clocks go forward 28 Mar
  // 23:30 UTC on 30 June is 00:30 on 1 July in the UK (BST).
  expect(todayInUK(new Date('2026-06-30T23:30:00Z'))).toBe('2026-07-01');
  // In winter the UK is on UTC.
  expect(todayInUK(new Date('2026-12-31T23:30:00Z'))).toBe('2026-12-31');
});
