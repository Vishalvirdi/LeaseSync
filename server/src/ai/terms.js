import { z } from 'zod';

// The key terms we pull out of a tenancy agreement (Stage 6). Plain data and
// Zod schemas only; no AI code here. Used by gemini.js (the response schema),
// the documents routes (checking and confirming), and the client (labels).
//
// tenancyField: confirming this term copies its value onto the tenancy.

const money = z.number().int().min(1).max(10_000_000); // pence
const text = z.string().trim().min(1).max(300);

export const TERMS = [
  { key: 'rentPence', label: 'Rent amount', kind: 'money', value: money, tenancyField: 'rentPence' },
  { key: 'rentFrequency', label: 'Rent paid', kind: 'choice', value: z.enum(['MONTHLY', 'WEEKLY']), tenancyField: 'rentFrequency' },
  { key: 'rentDueDay', label: 'Rent due day', kind: 'day', value: z.number().int().min(1).max(31), tenancyField: 'rentDueDay' },
  { key: 'startDate', label: 'Start date', kind: 'date', value: z.iso.date(), tenancyField: 'startDate' },
  { key: 'depositPence', label: 'Deposit', kind: 'money', value: money, tenancyField: 'depositPence' },
  { key: 'depositScheme', label: 'Deposit scheme', kind: 'text', value: z.string().trim().min(1).max(60), tenancyField: 'depositScheme' },
  { key: 'noticeToLeave', label: 'Notice to leave', kind: 'text', value: text },
  { key: 'repairs', label: 'Repairs', kind: 'text', value: text },
  { key: 'bills', label: 'Bills', kind: 'text', value: text },
  { key: 'councilTax', label: 'Council tax', kind: 'text', value: text },
  { key: 'garden', label: 'Garden', kind: 'text', value: text },
  { key: 'pets', label: 'Pets', kind: 'text', value: text },
  { key: 'fixedTerm', label: 'Mentions a fixed term', kind: 'yesno', value: z.boolean() },
  { key: 'breakClause', label: 'Mentions a break clause', kind: 'yesno', value: z.boolean() },
  { key: 'rentReview', label: 'Mentions a rent review clause', kind: 'yesno', value: z.boolean() },
];

// What we read from a landlord or agent letter (Stage 9). Confirming these
// never changes the tenancy itself: a confirmed rent increase is checked
// against the rules, and confirmed dates go on the calendar.
export const LETTER_KINDS = ['RENT_INCREASE', 'INSPECTION', 'GAS_SAFETY', 'REPAIR', 'OTHER'];
export const LETTER_TERMS = [
  { key: 'letterKind', label: 'What the letter is about', kind: 'letterKind', value: z.enum(LETTER_KINDS) },
  { key: 'letterDate', label: 'Date of the letter', kind: 'date', value: z.iso.date() },
  { key: 'newRentPence', label: 'New rent', kind: 'money', value: money },
  { key: 'newRentFrom', label: 'New rent starts', kind: 'date', value: z.iso.date() },
  { key: 'visitDate', label: 'Visit or appointment date', kind: 'date', value: z.iso.date() },
];

export const TERM_BY_KEY = Object.fromEntries([...TERMS, ...LETTER_TERMS].map((t) => [t.key, t]));
export const termsFor = (documentKind) => (documentKind === 'LETTER' ? LETTER_TERMS : TERMS);
export const LOW_CONFIDENCE = 0.7;

// What the AI returns for each term. "found: false" means "not in this
// agreement". The value is checked again per term (TERM_BY_KEY[key].value).
const answer = (value) =>
  z.object({
    found: z.boolean(),
    value: value.nullable(),
    quote: z.string().max(800),
    page: z.number().int().min(0),
    confidence: z.number().min(0).max(1),
  });

// Loose on purpose (any number/string/boolean per kind): a value that's out of
// range is dropped for that one term, instead of failing the whole answer.
const looseValue = {
  money: z.number(), choice: z.string(), day: z.number(), date: z.string(), text: z.string(),
  yesno: z.boolean(), letterKind: z.string(),
};
const schemaFor = (terms) => z.object(Object.fromEntries(terms.map((t) => [t.key, answer(looseValue[t.kind])])));

export const ExtractionSchema = schemaFor(TERMS);
export const LetterSchema = schemaFor(LETTER_TERMS);
