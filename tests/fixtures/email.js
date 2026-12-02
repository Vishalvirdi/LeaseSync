// Made-up emails (.eml text) for Stage 9 tests. Never real letters.

/**
 * Builds a raw email. `pdf` (a Buffer) is attached as letter.pdf if given.
 * The body's "fixture:letter-…" marker picks the fake AI answer.
 */
export function makeEml({ to, subject = 'Notice of rent increase', body, messageId, pdf } = {}) {
  const id = messageId ?? `<${Date.now()}.${Math.random().toString(36).slice(2)}@agent.example>`;
  const headers = [
    'From: Pat Morgan Lettings <lettings@agent.example>',
    `To: ${to}`,
    `Subject: ${subject}`,
    `Message-ID: ${id}`,
    'Date: Thu, 1 Jul 2027 09:00:00 +0100',
    'MIME-Version: 1.0',
  ];
  if (!pdf) {
    return [...headers, 'Content-Type: text/plain; charset=utf-8', '', body, ''].join('\r\n');
  }
  const b = 'leasesync-test-boundary';
  const base64 = pdf.toString('base64').replace(/.{76}/g, '$&\r\n');
  return [
    ...headers,
    `Content-Type: multipart/mixed; boundary="${b}"`,
    '',
    `--${b}`,
    'Content-Type: text/plain; charset=utf-8',
    '',
    body,
    `--${b}`,
    'Content-Type: application/pdf; name="letter.pdf"',
    'Content-Disposition: attachment; filename="letter.pdf"',
    'Content-Transfer-Encoding: base64',
    '',
    base64,
    `--${b}--`,
    '',
  ].join('\r\n');
}

// A rent increase letter with 7 weeks' notice: dated 1 July 2027, new rent
// from 19 August 2027 (49 days later). Every quote in
// tests/fixtures/ai/letter-rent-short.json is copied from these lines.
export const RENT_SHORT_BODY = [
  'Dear Sam Taylor,',
  'Notice of rent increase for Flat 2.',
  'This letter is dated 1 July 2027.',
  'Your rent will increase to 1,250 pounds per month from 19 August 2027.',
  'Please call me on 07700 900123 with any questions.',
  'Pat Morgan',
  'fixture:letter-rent-short',
].join('\n');

// The same, with more than 2 months' notice: new rent from 1 October 2027.
export const RENT_OK_BODY = [
  'Dear Sam Taylor,',
  'Notice of rent increase for Flat 2.',
  'This letter is dated 1 July 2027.',
  'Your rent will increase to 1,250 pounds per month from 1 October 2027.',
  'Pat Morgan',
  'fixture:letter-rent-ok',
].join('\n');
