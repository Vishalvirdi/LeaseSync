import { Router } from 'express';
import { prisma } from '../db.js';
import { z } from 'zod';
import { validate } from '../lib/validate.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { daysBetween, rentDueDates, todayInUK } from '../rules/rent.js';
import { LETTER_FLAG_KINDS } from '../rules/rentIncrease.js';

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

const dashboardQuery = z.object({ tenancyId: z.string().min(1).max(40).optional() });

// Everything the Home page needs in one request, for the chosen tenancy
// (?tenancyId=…) or, if none is given, the household's first active one.
// Every query is filtered by the household from the session.
dashboardRouter.get('/', validate(dashboardQuery, 'query'), async (req, res) => {
  const { tenancyId } = req.valid.query;
  const [user, tenancy] = await Promise.all([
    prisma.user.findFirst({
      where: { id: req.userId, memberships: { some: { householdId: req.householdId } } },
      select: { name: true },
    }),
    prisma.tenancy.findFirst({
      where: tenancyId
        ? { id: tenancyId, householdId: req.householdId }
        : { householdId: req.householdId, status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
    }),
  ]);
  if (!user) return res.status(401).json({ error: 'Please log in' });
  if (tenancyId && !tenancy) return res.status(404).json({ error: 'Not found' });

  const today = todayInUK();
  if (!tenancy) return res.json({ name: user.name, today, tenancy: null, upcoming: [] });

  const startDate = tenancy.startDate.toISOString().slice(0, 10);
  const rent = rentDueDates(
    { startDate, rentFrequency: tenancy.rentFrequency, rentDueDay: tenancy.rentDueDay },
    today,
    3
  ).map((date) => ({ id: `rent-${date}`, kind: 'RENT_DUE', date, amountPence: tenancy.rentPence }));

  const keyDates = await prisma.keyDate.findMany({
    where: { tenancyId: tenancy.id, date: { gte: new Date(`${today}T00:00:00Z`) } },
    orderBy: { date: 'asc' },
    take: 5,
  });

  // The next rent days and key dates together, soonest first (at most 6).
  const upcoming = [
    ...rent,
    ...keyDates.map((k) => ({
      id: k.id, kind: k.kind, date: k.date.toISOString().slice(0, 10), title: k.title,
    })),
  ]
    .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1))
    .slice(0, 6)
    .map((item) => ({ ...item, daysAway: daysBetween(today, item.date) }));

  const flags = await prisma.flag.findMany({ where: { tenancyId: tenancy.id }, select: { kind: true, documentId: true } });
  const letterFlags = flags.filter((f) => LETTER_FLAG_KINDS.includes(f.kind));
  const flagsCount = flags.length - letterFlags.length; // clauses only
  // Letters that may not follow the rules (Stage 9), one entry per letter.
  const letterWarnings = [...new Set(letterFlags.map((f) => f.documentId))].map((documentId) => ({ documentId }));

  res.json({
    name: user.name,
    today,
    flagsCount,
    letterWarnings,
    tenancy: {
      id: tenancy.id,
      nickname: tenancy.nickname,
      postcode: tenancy.postcode,
      startDate,
      rentPence: tenancy.rentPence,
      rentFrequency: tenancy.rentFrequency,
      rentDueDay: tenancy.rentDueDay,
      depositPence: tenancy.depositPence,
      depositScheme: tenancy.depositScheme,
    },
    upcoming,
  });
});
