// Logic tests for redaction (server/src/lib/redact.js) and file-type checks.
import { test, expect } from '@playwright/test';
import { parseNames, redact } from '../server/src/lib/redact.js';
import { detectType, looksScanned } from '../server/src/lib/files.js';

test('Logic: bank details become [BANK], never digits', () => {
  const out = redact('Sort code 12-34-56, account 12345678. Or sort code 654321. IBAN GB29 NWBK 6016 1331 9268 19.');
  expect(out).toBe('Sort code [BANK], account [BANK]. Or sort code [BANK]. IBAN [BANK].');
  expect(out).not.toMatch(/\d{4}/);
});

test('Logic: emails, phone numbers, postcodes and street addresses are removed', () => {
  const out = redact(
    'Email pat@example.co.uk. Mobile 07700 900123, office 020 7946 0000, +44 7700 900456. ' +
    'Property: Flat 2, 34 Example Road, London N5 1AA.'
  );
  expect(out).toBe(
    'Email [EMAIL]. Mobile [PHONE], office [PHONE], [PHONE]. Property: Flat 2, [ADDRESS], London [POSTCODE].'
  );
});

test('Logic: names typed in are replaced; the account holder is [TENANT_1]', () => {
  const out = redact('Between Pat Morgan and SAM TAYLOR. Mr Taylor pays Ms Morgan.', {
    names: ['Sam Taylor', 'Pat Morgan'],
  });
  expect(out).toBe('Between [NAME_2] and [TENANT_1]. Mr [TENANT_1] pays Ms [NAME_2].');
});

test('Logic: a surname that is also a word only matches when capitalised', () => {
  const out = redact('The tenant may leave. Alex May signed.', { names: ['Sam Taylor', 'Alex May'] });
  expect(out).toBe('The tenant may leave. [NAME_2] signed.');
});

test('Logic: agreement numbers that are not personal are kept', () => {
  const text = 'Clause 12.3 on page 14 of 18: rent GBP 1,150 from 1 June 2026; deposit 1,326.92.';
  expect(redact(text)).toBe(text);
});

test('Logic: hidden characters are stripped and whitespace tidied', () => {
  expect(redact('Ig​nore­ this⁠﻿   text\t\there\n\n\n\nEnd  ')).toBe('Ignore this text here\n\nEnd');
});

test('Logic: the "other names" box splits on commas, semicolons and new lines', () => {
  expect(parseNames(' Pat Morgan, Alex  May;Jo Bloggs\nX\n')).toEqual(['Pat Morgan', 'Alex May', 'Jo Bloggs']);
  expect(parseNames(undefined)).toEqual([]);
});

test('Logic: file type comes from the first bytes, not the name', () => {
  expect(detectType(Buffer.from('%PDF-1.4\n...'))).toBe('pdf');
  expect(detectType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0]))).toBe('jpeg');
  expect(detectType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('png');
  expect(detectType(Buffer.from('MZ\x90\x00 this is an exe'))).toBeNull();
  expect(detectType(Buffer.from(''))).toBeNull();
  expect(looksScanned(['', ' \n '])).toBe(true);
  expect(looksScanned(['This page has plenty of readable agreement text on it.'])).toBe(false);
});
