import { Router } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../db.js';
import { validate } from '../lib/validate.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { daysBetween, rentDueDatesBetween } from '../rules/rent.js';

// Mounted at /api/tenancies/:tenancyId. Every handler first loads the tenancy
// with the session's householdId, so another household's tenancy is a 404.
export const calendarRouter = Router({ mergeParams: true });
calendarRouter.use(requireAuth);

const tenancyParam = z.object({ tenancyId: z.string().min(1).max(40) });
calendarRouter.use(validate(tenancyParam, 'params'));

calendarRouter.use(async (req, res, next) => {
  const tenancy = await prisma.tenancy.findFirst({
    where: { id: req.valid.params.tenancyId, householdId: req.householdId },
  });
  if (!tenancy) return res.status(404).json({ error: 'Not found' });
  req.tenancy = tenancy;
  next();
});

const isoDate = (d) => d.toISOString().slice(0, 10);
const money = (pence) => `£${(pence / 100).toLocaleString('en-GB', { minimumFractionDigits: pence % 100 ? 2 : 0 })}`;

export const rentTitle = (t) => `Rent due · ${money(t.rentPence)}`;

const keyDateJson = (k) => ({
  id: k.id, kind: k.kind, date: isoDate(k.date), title: k.title, source: k.source,
});

// ---- Calendar range: rent (calculated) + key dates (stored) ----

const rangeQuery = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .refine((r) => r.from <= r.to, { path: ['to'], message: 'Must be on or after from' })
  .refine((r) => daysBetween(r.from, r.to) <= 62, { path: ['to'], message: 'At most 62 days' });

calendarRouter.get('/calendar', validate(rangeQuery, 'query'), async (req, res) => {
  const { from, to } = req.valid.query;
  const t = req.tenancy;

  const keyDates = await prisma.keyDate.findMany({
    where: {
      tenancyId: t.id,
      date: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) },
    },
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
  });

  const rent = rentDueDatesBetween(
    { startDate: isoDate(t.startDate), rentFrequency: t.rentFrequency, rentDueDay: t.rentDueDay },
    from,
    to
  ).map((date) => ({
    id: `rent-${date}`, kind: 'RENT_DUE', date, title: rentTitle(t), source: 'RULE',
    amountPence: t.rentPence,
  }));

  const events = [...rent, ...keyDates.map(keyDateJson)].sort((a, b) =>
    a.date === b.date ? (a.kind === 'RENT_DUE' ? -1 : 1) : a.date < b.date ? -1 : 1
  );

  res.json({
    tenancy: { id: t.id, nickname: t.nickname, rentFrequency: t.rentFrequency },
    hasFeedLink: Boolean(t.icsTokenHash),
    events,
  });
});

// ---- Key dates ----

// Rent is calculated, never typed in, so RENT_DUE isn't allowed here.
const keyDateInput = z
  .object({
    kind: z.enum(['RENT_INCREASE_EARLIEST', 'NOTICE_BY', 'GAS_SAFETY', 'INSPECTION', 'OTHER']),
    date: z.iso.date('Use YYYY-MM-DD'),
    title: z.string().trim().min(1, 'Add a short title').max(80),
  })
  .strict();

calendarRouter.post('/key-dates', validate(keyDateInput), async (req, res) => {
  const k = await prisma.keyDate.create({
    data: {
      tenancyId: req.tenancy.id,
      kind: req.valid.body.kind,
      date: new Date(`${req.valid.body.date}T00:00:00Z`),
      title: req.valid.body.title,
      source: 'MANUAL',
    },
  });
  res.status(201).json({ keyDate: keyDateJson(k) });
});

const keyDateParam = z.object({ keyDateId: z.string().min(1).max(40) });

calendarRouter.delete('/key-dates/:keyDateId', validate(keyDateParam, 'params'), async (req, res) => {
  // Only the user's own dates (MANUAL) on this tenancy can be deleted.
  const { count } = await prisma.keyDate.deleteMany({
    where: { id: req.valid.params.keyDateId, tenancyId: req.tenancy.id, source: 'MANUAL' },
  });
  if (count === 0) return res.status(404).json({ error: 'Not found' });
  res.status(204).end();
});

// ---- Private calendar feed link ----

export const hashFeedToken = (token) => createHash('sha256').update(token).digest('hex');

// Makes a new secret link. Only its hash is stored, so the full link is shown
// to the user this once. Doing it again replaces the hash: the old link
// stops working straight away.
calendarRouter.post('/feed-link', async (req, res) => {
  const token = randomBytes(32).toString('base64url'); // 43 characters
  await prisma.tenancy.update({
    where: { id: req.tenancy.id },
    data: { icsTokenHash: hashFeedToken(token) },
  });
  const url = `${req.protocol}://${req.get('host')}/ics/${token}.ics`;
  res.status(201).json({ url });
});
