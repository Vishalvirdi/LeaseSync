import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { validate } from '../lib/validate.js';
import { loadTenancy } from '../middleware/loadTenancy.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { noticeToLeaveBy } from '../rules/notice.js';
import { checkRentIncreaseLetter, LETTER_FLAG_KINDS } from '../rules/rentIncrease.js';
import { daysBetween, todayInUK } from '../rules/rent.js';
import { RULES_LABEL } from '../rules/sources.js';

// Stage 7: clause checks, rule dates, the move-out planner and the rent
// increase notice checker. Mounted at /api/tenancies/:tenancyId; every
// handler only sees a tenancy in the session's household.
export const checksRouter = Router({ mergeParams: true });
checksRouter.use(requireAuth, loadTenancy);

const iso = (d) => d.toISOString().slice(0, 10);

// ---- Everything the Clause checks page shows ----
checksRouter.get('/checks', async (req, res) => {
  const t = req.tenancy;
  const [flags, ruleDates, termCounts] = await Promise.all([
    prisma.flag.findMany({ where: { tenancyId: t.id }, orderBy: { createdAt: 'asc' } }),
    prisma.keyDate.findMany({ where: { tenancyId: t.id, source: 'RULE' }, orderBy: { date: 'asc' } }),
    prisma.term.groupBy({
      by: ['status'],
      where: { document: { tenancyId: t.id, kind: 'AGREEMENT' } },
      _count: { _all: true },
    }),
  ]);
  const count = (s) => termCounts.find((c) => c.status === s)?._count._all ?? 0;
  const flagJson = (f) => ({
    id: f.id, kind: f.kind, title: f.title, explanation: f.explanation,
    quote: f.quote, page: f.page, documentId: f.documentId,
    source: { name: f.sourceName, url: f.sourceUrl },
  });
  const isLetterFlag = (f) => LETTER_FLAG_KINDS.includes(f.kind);
  res.json({
    rules: RULES_LABEL,
    flags: flags.filter((f) => !isLetterFlag(f)).map(flagJson), // clauses in the agreement
    letterFlags: flags.filter(isLetterFlag).map(flagJson), // rent increase letters (Stage 9)
    ruleDates: ruleDates.map((k) => ({
      id: k.id, kind: k.kind, date: iso(k.date), title: k.title, note: k.note, sourceUrl: k.sourceUrl,
    })),
    terms: { confirmed: count('CONFIRMED'), pending: count('PENDING') },
    lastRentIncrease: t.lastRentIncrease ? iso(t.lastRentIncrease) : null,
    startDate: iso(t.startDate),
  });
});

// ---- Move-out planner: "to leave on X, give notice by Y" ----
const moveOutQuery = z.object({ leaveOn: z.iso.date('Use YYYY-MM-DD') });

checksRouter.get('/move-out', validate(moveOutQuery, 'query'), (req, res) => {
  const { leaveOn } = req.valid.query;
  const today = todayInUK();
  if (leaveOn <= today) {
    return res.status(400).json({ error: 'Invalid input', fields: { leaveOn: ['Pick a date in the future'] } });
  }
  const result = noticeToLeaveBy(leaveOn);
  const daysLeft = daysBetween(today, result.date);
  res.json({
    leaveOn,
    noticeBy: result.date,
    daysLeft, // negative: the deadline has passed
    tooLate: daysLeft < 0,
    explanation: result.explanation,
    source: result.source,
    rules: result.rules,
  });
});

// ---- Check a rent increase notice ----
const rentCheckBody = z
  .object({
    letterDate: z.iso.date('Use YYYY-MM-DD'),
    newRentFrom: z.iso.date('Use YYYY-MM-DD'),
    lastIncrease: z.iso.date('Use YYYY-MM-DD').nullish(),
  })
  .strict()
  .refine((b) => b.newRentFrom > b.letterDate, {
    path: ['newRentFrom'],
    message: 'The new rent must start after the notice date',
  });

checksRouter.post('/rent-increase-check', validate(rentCheckBody), (req, res) => {
  const t = req.tenancy;
  const { letterDate, newRentFrom } = req.valid.body;
  // No last increase given: use the tenancy's, or its start date.
  const lastIncrease = req.valid.body.lastIncrease ?? iso(t.lastRentIncrease ?? t.startDate);
  res.json({ lastIncrease, ...checkRentIncreaseLetter({ letterDate, newRentFrom, lastIncrease }) });
});
