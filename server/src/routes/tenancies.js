import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { validate } from '../lib/validate.js';
import { postcodeField } from '../lib/postcode.js';
import { recalculateRules } from '../lib/recalculate.js';
import { requireAuth } from '../middleware/requireAuth.js';

export const tenanciesRouter = Router();
tenanciesRouter.use(requireAuth);

const tenancyInput = z
  .object({
    nickname: z.string().trim().min(1, 'Required').max(60),
    postcode: postcodeField,
    startDate: z.iso.date('Use YYYY-MM-DD'),
    rentPence: z.number().int().positive().max(10_000_000),
    rentFrequency: z.enum(['MONTHLY', 'WEEKLY']),
    rentDueDay: z.number().int().min(1).max(31),
    depositPence: z.number().int().min(0).max(10_000_000).nullish(),
    depositScheme: z.string().trim().max(60).nullish(),
    lastRentIncrease: z.iso.date('Use YYYY-MM-DD').nullish(),
  })
  .strict() // unknown fields (like householdId) are rejected, not ignored
  .refine((t) => t.rentFrequency === 'MONTHLY' || t.rentDueDay <= 7, {
    path: ['rentDueDay'],
    message: 'For weekly rent, use 1 (Monday) to 7 (Sunday)',
  })
  .refine((t) => !t.lastRentIncrease || t.lastRentIncrease >= t.startDate, {
    path: ['lastRentIncrease'],
    message: "Can't be before the tenancy started",
  });

const idParam = z.object({ id: z.string().min(1).max(40) });

// Database row → JSON for the client (dates as YYYY-MM-DD).
function toJson(t) {
  return {
    id: t.id,
    nickname: t.nickname,
    postcode: t.postcode,
    startDate: t.startDate.toISOString().slice(0, 10),
    rentPence: t.rentPence,
    rentFrequency: t.rentFrequency,
    rentDueDay: t.rentDueDay,
    depositPence: t.depositPence,
    depositScheme: t.depositScheme,
    lastRentIncrease: t.lastRentIncrease ? t.lastRentIncrease.toISOString().slice(0, 10) : null,
    status: t.status,
    endedAt: t.endedAt ? t.endedAt.toISOString() : null,
  };
}

function toData(input) {
  return {
    ...input,
    startDate: new Date(`${input.startDate}T00:00:00Z`),
    depositPence: input.depositPence ?? null,
    depositScheme: input.depositScheme || null,
    lastRentIncrease: input.lastRentIncrease ? new Date(`${input.lastRentIncrease}T00:00:00Z`) : null,
  };
}

// Every query below filters by req.householdId (from the session).
// Another household's tenancy is simply "not found": 404.

tenanciesRouter.get('/', async (req, res) => {
  const rows = await prisma.tenancy.findMany({
    where: { householdId: req.householdId },
    orderBy: { createdAt: 'asc' },
  });
  res.json({ tenancies: rows.map(toJson) });
});

tenanciesRouter.post('/', validate(tenancyInput), async (req, res) => {
  const row = await prisma.tenancy.create({
    data: { ...toData(req.valid.body), householdId: req.householdId },
  });
  await recalculateRules(row.id);
  res.status(201).json({ tenancy: toJson(row) });
});

tenanciesRouter.get('/:id', validate(idParam, 'params'), async (req, res) => {
  const row = await prisma.tenancy.findFirst({
    where: { id: req.valid.params.id, householdId: req.householdId },
  });
  if (!row) return res.status(404).json({ error: 'Not found' });
  res.json({ tenancy: toJson(row) });
});

tenanciesRouter.put(
  '/:id',
  validate(idParam, 'params'),
  validate(tenancyInput),
  async (req, res) => {
    const { count } = await prisma.tenancy.updateMany({
      where: { id: req.valid.params.id, householdId: req.householdId },
      data: toData(req.valid.body),
    });
    if (count === 0) return res.status(404).json({ error: 'Not found' });
    await recalculateRules(req.valid.params.id);
    const row = await prisma.tenancy.findFirst({
      where: { id: req.valid.params.id, householdId: req.householdId },
    });
    res.json({ tenancy: toJson(row) });
  }
);

// Deletes the tenancy and, through the database's cascade, its key dates,
// documents and pages. Only the household's OWNER may do this (flatmates
// added in Stage 11 will be MEMBERs).
tenanciesRouter.delete('/:id', validate(idParam, 'params'), async (req, res) => {
  const membership = await prisma.membership.findUnique({
    where: { userId_householdId: { userId: req.userId, householdId: req.householdId } },
    select: { role: true },
  });
  const { count } =
    membership?.role === 'OWNER'
      ? await prisma.tenancy.deleteMany({
          where: { id: req.valid.params.id, householdId: req.householdId },
        })
      : { count: -1 };
  if (count === -1) return res.status(403).json({ error: 'Only the account owner can delete a tenancy' });
  if (count === 0) return res.status(404).json({ error: 'Not found' });
  res.status(204).end();
});

// Stage 12: mark a tenancy ended (or active again). 90 days after it ends,
// the hourly tick deletes its documents' text. Owner only, because it leads to
// deletion. Ended tenancies get no reminder emails.
const statusInput = z.object({ status: z.enum(['ACTIVE', 'ENDED']) }).strict();

tenanciesRouter.put('/:id/status', validate(idParam, 'params'), validate(statusInput), async (req, res) => {
  if (req.role !== 'OWNER') return res.status(403).json({ error: 'Only the household owner can do this' });
  const { status } = req.valid.body;
  const { count } = await prisma.tenancy.updateMany({
    where: { id: req.valid.params.id, householdId: req.householdId },
    data: { status, endedAt: status === 'ENDED' ? new Date() : null },
  });
  if (!count) return res.status(404).json({ error: 'Not found' });
  const row = await prisma.tenancy.findFirst({ where: { id: req.valid.params.id, householdId: req.householdId } });
  res.json({ tenancy: toJson(row) });
});
