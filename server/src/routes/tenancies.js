import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { validate } from '../lib/validate.js';
import { requireAuth } from '../middleware/requireAuth.js';

export const tenanciesRouter = Router();
tenanciesRouter.use(requireAuth);

// UK postcode shape, e.g. "SW1A 1AA" or "M1 1AE".
const UK_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/i;

const tenancyInput = z
  .object({
    nickname: z.string().trim().min(1, 'Required').max(60),
    postcode: z
      .string()
      .trim()
      .regex(UK_POSTCODE, 'Enter a UK postcode')
      .transform((p) => p.toUpperCase().replace(/\s+/g, '').replace(/(.{3})$/, ' $1')),
    startDate: z.iso.date('Use YYYY-MM-DD'),
    rentPence: z.number().int().positive().max(10_000_000),
    rentFrequency: z.enum(['MONTHLY', 'WEEKLY']),
    rentDueDay: z.number().int().min(1).max(31),
    depositPence: z.number().int().min(0).max(10_000_000).nullish(),
    depositScheme: z.string().trim().max(60).nullish(),
  })
  .strict() // unknown fields (like householdId) are rejected, not ignored
  .refine((t) => t.rentFrequency === 'MONTHLY' || t.rentDueDay <= 7, {
    path: ['rentDueDay'],
    message: 'For weekly rent, use 1 (Monday) to 7 (Sunday)',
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
    status: t.status,
  };
}

function toData(input) {
  return {
    ...input,
    startDate: new Date(`${input.startDate}T00:00:00Z`),
    depositPence: input.depositPence ?? null,
    depositScheme: input.depositScheme || null,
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
    const row = await prisma.tenancy.findFirst({
      where: { id: req.valid.params.id, householdId: req.householdId },
    });
    res.json({ tenancy: toJson(row) });
  }
);
