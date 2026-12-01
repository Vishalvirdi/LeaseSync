// Removes personal details from document text BEFORE it is saved (and, from
// Stage 6, before anything is sent to Gemini). Tested in tests/redact.spec.js.
//
// Replaced with placeholders:
//   the user's own name → [TENANT_1]; other names they typed → [NAME_2], [NAME_3]…
//   emails [EMAIL], phone numbers [PHONE], sort codes / account numbers /
//   IBANs [BANK], UK postcodes [POSTCODE], street addresses [ADDRESS].
// Also strips invisible characters (a common way to hide text) and tidies
// whitespace.

// Zero-width spaces/joiners, word joiner, byte-order mark, soft hyphen, and
// control characters other than tab and newline.
const HIDDEN = /[​-‏⁠-⁤﻿­‪-‮\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const IBAN = /\bGB\d{2}\s?[A-Z]{4}(?:\s?\d){14}\b/gi;
// UK phone numbers: 07700 900123, 020 7946 0000, +44 7700 900123, 0161-496-0000.
const PHONE = /(?:\+44\s?\(?0?\)?\s?|\b0)\d(?:[\s-]?\d){8,9}\b/g;
const SORT_CODE = /\b\d{2}[-\s]\d{2}[-\s]\d{2}\b/g;
const SORT_CODE_LABELLED = /\b(sort\s*code\s*:?\s*)\d{6}\b/gi;
const ACCOUNT_NUMBER = /\b\d{8}\b/g;
const POSTCODE = /\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b/gi;
// "34 Example Road", "Flat 2, 10a High Street" (the number and street name).
const STREET =
  /\b\d{1,4}[A-Za-z]?,?\s+(?:[A-Z][a-z'-]+\s+){1,3}(?:Road|Rd|Street|St|Avenue|Ave|Lane|Ln|Close|Drive|Dr|Way|Place|Court|Ct|Gardens|Gdns|Crescent|Cres|Terrace|Grove|Park|Square|Sq|Hill|Row|Mews|Walk|Rise|Parade|Green|Vale|View)\b\.?/g;

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Turns typed names into patterns. The full name matches in any case; the
// surname alone (3+ letters) matches only when capitalised, so a surname like
// "May" doesn't remove the word "may" from the agreement.
function namePatterns(names) {
  const out = [];
  names.forEach((raw, i) => {
    const name = raw.trim().replace(/\s+/g, ' ');
    if (name.length < 2) return;
    const label = i === 0 ? '[TENANT_1]' : `[NAME_${i + 1}]`;
    const parts = name.split(' ');
    out.push({ re: new RegExp(`\\b${parts.map(escapeRegex).join('\\s+')}\\b`, 'gi'), label });
    const surname = parts[parts.length - 1];
    if (parts.length > 1 && surname.length >= 3) {
      const cap = surname[0].toUpperCase() + surname.slice(1).toLowerCase();
      out.push({ re: new RegExp(`\\b${escapeRegex(cap)}\\b`, 'g'), label });
    }
  });
  return out;
}

/**
 * @param {string} text
 * @param {{ names?: string[] }} options  names[0] is the account holder
 */
export function redact(text, { names = [] } = {}) {
  let t = String(text).replace(HIDDEN, '');

  t = t
    .replace(EMAIL, '[EMAIL]')
    .replace(IBAN, '[BANK]')
    .replace(SORT_CODE_LABELLED, '$1[BANK]')
    .replace(SORT_CODE, '[BANK]')
    .replace(PHONE, '[PHONE]')
    .replace(ACCOUNT_NUMBER, '[BANK]')
    .replace(STREET, '[ADDRESS]')
    .replace(POSTCODE, '[POSTCODE]');

  for (const { re, label } of namePatterns(names)) t = t.replace(re, label);

  // Tidy whitespace: single spaces, no trailing spaces, at most one blank line.
  return t
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Splits the "other names to hide" box: commas, semicolons or new lines.
export function parseNames(input) {
  return String(input ?? '')
    .split(/[,;\n]/)
    .map((n) => n.trim().replace(/\s+/g, ' '))
    .filter((n) => n.length >= 2 && n.length <= 60)
    .slice(0, 10);
}
