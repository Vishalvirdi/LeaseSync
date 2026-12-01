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
  const upcoming = rentDueDates(
    { startDate, rentFrequency: tenancy.rentFrequency, rentDueDay: tenancy.rentDueDay },
    today,
    3
  ).map((date) => ({
    kind: 'RENT_DUE',
    date,
    daysAway: daysBetween(today, date),
    amountPence: tenancy.rentPence,
  }));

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
