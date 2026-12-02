import { createHash, randomBytes } from 'node:crypto';
import { simpleParser } from 'mailparser';
import { prisma } from '../db.js';
import { detectType, looksScanned, pdfPages, PdfError } from './files.js';
import { redact } from './redact.js';

// Stage 9: letters forwarded by email. Each tenancy gets a private address
// like leasesync.in+k3v7q2m9xa@gmail.com (INBOX_ADDRESS plus a token). Gmail
// delivers every "+anything" address to the same inbox; the token says which
// tenancy an email is for. Nothing about the sender is stored, and the email
// text is redacted before it's saved, like an upload.

export const EMAIL_LIMITS = {
  attachments: 3, // PDFs read per email
  attachmentBytes: 10 * 1024 * 1024,
  pagesPerPdf: 20,
  pages: 30, // in total, the email text included
};

const TOKEN_CHARS = 'abcdefghijklmnopqrstuvwxyz234567';
export function newInboxToken() {
  return [...randomBytes(10)].map((b) => TOKEN_CHARS[b % 32]).join('');
}

/** The forwarding address for a token, or null if INBOX_ADDRESS isn't set. */
export function inboxAddress(token) {
  const base = process.env.INBOX_ADDRESS;
  const at = base?.indexOf('@') ?? -1;
  if (!base || at < 1) return null;
  return `${base.slice(0, at)}+${token}@${base.slice(at + 1)}`;
}

// Every address the email was sent to (To, Cc, and the headers Gmail adds),
// so the "+token" is found however it was forwarded.
function recipients(parsed) {
  const list = [];
  for (const field of [parsed.to, parsed.cc].flat().filter(Boolean)) {
    for (const a of field.value ?? []) if (a.address) list.push(a.address);
  }
  for (const name of ['delivered-to', 'x-original-to', 'envelope-to']) {
    const v = parsed.headers.get(name);
    for (const item of [v].flat().filter(Boolean)) list.push(typeof item === 'string' ? item : item.text ?? '');
  }
  return list;
}

/** The token in the first "+token@" recipient, or null. */
export function findToken(addresses) {
  for (const a of addresses) {
    const m = /\+([a-z2-7]{10})@/i.exec(String(a));
    if (m) return m[1].toLowerCase();
  }
  return null;
}

/**
 * Saves one raw email (an .eml file's contents) as a LETTER document.
 * @returns {{ status: 'created', documentId } | { status: 'duplicate' | 'unknown' | 'empty' }}
 *   unknown: no token, or no tenancy has it (the email is skipped).
 */
export async function ingestEmail(raw) {
  const parsed = await simpleParser(raw, { skipImageLinks: true, skipTextToHtml: true });
  const token = findToken(recipients(parsed));
  const tenancy = token
    ? await prisma.tenancy.findUnique({ where: { inboxToken: token }, select: { id: true, householdId: true } })
    : null;
  if (!tenancy) return { status: 'unknown' };

  // The same email forwarded twice is saved once.
  const messageId = (parsed.messageId || `sha256:${createHash('sha256').update(raw).digest('hex')}`).slice(0, 300);
  const existing = await prisma.document.findFirst({ where: { tenancyId: tenancy.id, messageId }, select: { id: true } });
  if (existing) return { status: 'duplicate' };

  // Names to hide: everyone in the household.
  const members = await prisma.membership.findMany({
    where: { householdId: tenancy.householdId },
    select: { user: { select: { name: true } } },
    orderBy: { createdAt: 'asc' },
  });
  const names = members.map((m) => m.user.name).filter(Boolean);

  // Page 1 is the email itself; then each PDF attachment's pages.
  const texts = [];
  const body = (parsed.text || '').trim();
  if (body.replace(/\s/g, '').length >= 20) texts.push(body);
  const pdfs = (parsed.attachments ?? [])
    .filter((a) => a.size <= EMAIL_LIMITS.attachmentBytes && detectType(a.content) === 'pdf')
    .slice(0, EMAIL_LIMITS.attachments);
  for (const a of pdfs) {
    try {
      const pages = await pdfPages(a.content, { maxPages: EMAIL_LIMITS.pagesPerPdf });
      if (!looksScanned(pages)) texts.push(...pages);
    } catch (err) {
      if (!(err instanceof PdfError)) throw err; // a broken PDF is skipped
    }
  }
  const pages = texts.slice(0, EMAIL_LIMITS.pages).map((text, i) => ({ number: i + 1, text: redact(text, { names }) }));
  if (pages.length === 0) return { status: 'empty' };

  const subject = redact(parsed.subject?.trim() || '', { names }).replace(/\s+/g, ' ').replace(/^(fwd?|fw):\s*/i, '');
  try {
    const doc = await prisma.document.create({
      data: {
        tenancyId: tenancy.id,
        kind: 'LETTER',
        status: 'NEW', // read by the hourly tick, or "Read with AI" in Review
        name: `Email: ${subject || 'from your landlord or agent'}`.slice(0, 120),
        pageCount: pages.length,
        messageId,
        pages: { create: pages },
      },
    });
    return { status: 'created', documentId: doc.id };
  } catch (err) {
    if (err?.code === 'P2002') return { status: 'duplicate' }; // saved at the same moment
    throw err;
  }
}
