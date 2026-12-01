import { Router } from 'express';
import { prisma } from '../db.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { daysBetween, rentDueDates, todayInUK } from '../rules/rent.js';

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

// Everything the Home page needs in one request.
// Every query is filtered by the household from the session.
dashboardRouter.get('/', async (req, res) => {
  const [user, tenancy] = await Promise.all([
    prisma.user.findFirst({
      where: { id: req.userId, memberships: { some: { householdId: req.householdId } } },
      select: { name: true },
    }),
    prisma.tenancy.findFirst({
      where: { householdId: req.householdId, status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
    }),
  ]);
  if (!user) return res.status(401).json({ error: 'Please log in' });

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

  res.json({
    name: user.name,
    today,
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
