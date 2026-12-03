import { createHash, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { prisma } from '../db.js';
import { AiBusyError } from '../ai/gemini.js';
import { readInbox } from '../lib/inbox.js';
import { readDocument } from '../lib/readDocument.js';
import { sendDueReminders } from '../lib/reminders.js';
import { isIsoDate } from '../rules/dates.js';

// Stage 9: the hourly tick. GitHub Actions (.github/workflows/tick.yml) calls
// POST /api/cron/tick with the X-Tick-Secret header. Mounted before the
// Origin check and sessions: it's a machine call, and the secret is the key.
export const cronRouter = Router();

const LETTER_TEXT_DAYS = 30; // letter text is deleted after 30 days
const DOCS_PER_TICK = 10;
const ENDED_TEXT_DAYS = 90; // agreement text, after the tenancy is marked ended

// Compares the secret in constant time. Hashing first makes both sides the
// same length, which timingSafeEqual needs.
function secretOk(given) {
  const expected = process.env.CRON_SECRET;
  if (!expected || expected.length < 16 || typeof given !== 'string') return false;
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

const tickLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: process.env.NODE_ENV === 'test' ? 1000 : 6,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests' },
});

cronRouter.post('/tick', tickLimiter, async (req, res) => {
  if (!secretOk(req.get('x-tick-secret'))) return res.status(401).json({ error: 'Unauthorized' });
  const report = {};

  // 1. Forwarded emails become letters.
  try {
    report.inbox = await readInbox();
  } catch (err) {
    console.error(`Tick: inbox failed (${err?.name ?? 'Error'})`);
    report.inbox = { error: true };
  }

  // 2. Finish documents still waiting for AI, one at a time: letters first
  //    (they arrive by email and nobody has pressed "Read"), oldest first.
  //    Stop at the first "busy" (429); the next tick carries on.
  // Tests run in parallel against one database, so a test may limit the
  // tick to its own tenancy. Production ignores this.
  const only = process.env.NODE_ENV === 'test' && typeof req.body?.onlyTenancyId === 'string'
    ? { tenancyId: req.body.onlyTenancyId }
    : {};
  const waiting = await prisma.document.findMany({
    where: { status: 'NEW', textDeletedAt: null, ...only },
    orderBy: [{ kind: 'desc' }, { receivedAt: 'asc' }], // LETTER sorts after AGREEMENT, so desc = letters first
    take: DOCS_PER_TICK,
    select: { id: true, kind: true, tenancyId: true },
  });
  report.documents = { read: 0, failed: 0, busy: false };
  for (const doc of waiting) {
    try {
      await readDocument(doc);
      report.documents.read += 1;
    } catch (err) {
      if (err instanceof AiBusyError) {
        report.documents.busy = true;
        break;
      }
      report.documents.failed += 1;
    }
  }

  // 3. Delete letter text older than 30 days. The confirmed dates and flags
  //    stay; the pages (and so the quotes' context) go.
  const cutoff = new Date(Date.now() - LETTER_TEXT_DAYS * 24 * 60 * 60 * 1000);
  const old = await prisma.document.findMany({
    where: { kind: 'LETTER', receivedAt: { lt: cutoff }, textDeletedAt: null },
    select: { id: true },
  });
  if (old.length) {
    const ids = old.map((d) => d.id);
    await prisma.$transaction([
      prisma.page.deleteMany({ where: { documentId: { in: ids } } }),
      prisma.document.updateMany({ where: { id: { in: ids } }, data: { textDeletedAt: new Date() } }),
    ]);
  }
  report.lettersCleared = old.length;

  // 3b. Stage 12: 90 days after a tenancy is marked ended, delete its
  //     documents' text too. Confirmed terms, dates and flags stay until the
  //     tenancy or the account is deleted.
  const endedCutoff = new Date(Date.now() - ENDED_TEXT_DAYS * 24 * 60 * 60 * 1000);
  const endedDocs = await prisma.document.findMany({
    where: { textDeletedAt: null, tenancy: { status: 'ENDED', endedAt: { lt: endedCutoff } } },
    select: { id: true },
  });
  if (endedDocs.length) {
    const ids = endedDocs.map((d) => d.id);
    await prisma.$transaction([
      prisma.page.deleteMany({ where: { documentId: { in: ids } } }),
      prisma.document.updateMany({ where: { id: { in: ids } }, data: { textDeletedAt: new Date() } }),
    ]);
  }
  report.endedCleared = endedDocs.length;

  // 4. Reminder emails (Stage 10). In tests, `today` may be set so a test
  //    doesn't depend on the real date.
  try {
    report.reminders = await sendDueReminders({
      ...(only.tenancyId ? { onlyTenancyId: only.tenancyId } : {}),
      ...(process.env.NODE_ENV === 'test' && isIsoDate(req.body?.today) ? { today: req.body.today } : {}),
    });
  } catch (err) {
    console.error(`Tick: reminders failed (${err?.name ?? 'Error'})`);
    report.reminders = { error: true };
  }

  res.json(report);
});
