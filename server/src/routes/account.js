import { Router } from 'express';
import argon2 from 'argon2';
import { z } from 'zod';
import { prisma } from '../db.js';
import { validate } from '../lib/validate.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { accountLimiter } from '../middleware/security.js';

// Stage 12: "Download my data" and "Delete account" (Settings → Privacy).
export const accountRouter = Router();
accountRouter.use(requireAuth);

const day = (d) => (d ? d.toISOString().slice(0, 10) : null);

// Everything LeaseSync holds that this user can see, as one JSON file: their
// account, and every household they belong to with its tenancies, dates,
// documents (redacted page text), terms and flags. Never the password hash.
accountRouter.get('/export', accountLimiter, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.userId },
    select: {
      name: true, email: true, postcode: true, createdAt: true,
      remind7Days: true, remind1Day: true, remindRentDay: true,
      memberships: { select: { householdId: true, role: true, createdAt: true } },
    },
  });
  if (!user) return res.status(401).json({ error: 'Please log in' });

  const households = [];
  for (const m of user.memberships) {
    const [members, tenancies] = await Promise.all([
      prisma.membership.findMany({
        where: { householdId: m.householdId },
        select: { role: true, user: { select: { name: true } } },
      }),
      prisma.tenancy.findMany({
        where: { householdId: m.householdId },
        orderBy: { createdAt: 'asc' },
        include: {
          keyDates: { orderBy: { date: 'asc' } },
          flags: true,
          documents: {
            orderBy: { receivedAt: 'asc' },
            include: { pages: { orderBy: { number: 'asc' } }, terms: true },
          },
        },
      }),
    ]);
    households.push({
      yourRole: m.role,
      joined: m.createdAt,
      members: members.map((x) => ({ name: x.user.name, role: x.role })),
      tenancies: tenancies.map((t) => ({
        nickname: t.nickname,
        postcode: t.postcode,
        startDate: day(t.startDate),
        rentPence: t.rentPence,
        rentFrequency: t.rentFrequency,
        rentDueDay: t.rentDueDay,
        depositPence: t.depositPence,
        depositScheme: t.depositScheme,
        lastRentIncrease: day(t.lastRentIncrease),
        status: t.status,
        endedAt: t.endedAt,
        keyDates: t.keyDates.map((k) => ({ kind: k.kind, date: day(k.date), title: k.title, source: k.source, note: k.note })),
        flags: t.flags.map((f) => ({ kind: f.kind, title: f.title, explanation: f.explanation, quote: f.quote, page: f.page })),
        documents: t.documents.map((d) => ({
          kind: d.kind,
          name: d.name,
          receivedAt: d.receivedAt,
          textDeletedAt: d.textDeletedAt,
          pages: d.pages.map((p) => ({ number: p.number, text: p.text })),
          terms: d.terms.map((x) => ({
            key: x.key, value: x.value, editedValue: x.editedValue, quote: x.quote, page: x.page, status: x.status,
          })),
        })),
      })),
    });
  }

  res.set('Content-Disposition', `attachment; filename="leasesync-data-${day(new Date())}.json"`);
  res.set('Cache-Control', 'no-store');
  res.json({
    exportedAt: new Date().toISOString(),
    account: {
      name: user.name, email: user.email, postcode: user.postcode, createdAt: user.createdAt,
      reminders: { sevenDays: user.remind7Days, oneDay: user.remind1Day, rentDay: user.remindRentDay },
    },
    households,
  });
});

const deleteBody = z.object({ password: z.string().min(1, 'Enter your password').max(200) }).strict();

// Deletes the account and everything in it. The password is asked again.
// Households this user OWNS are deleted with all their tenancies, documents,
// pages, terms, dates, flags and invites (database cascades); flatmates in
// them lose access. In households they only joined, just their membership
// goes. Then the user row (reminder logs, invites made) and every session.
accountRouter.delete('/', accountLimiter, validate(deleteBody), async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.userId },
    select: { id: true, passwordHash: true, memberships: { select: { householdId: true, role: true } } },
  });
  if (!user || !(await argon2.verify(user.passwordHash, req.valid.body.password))) {
    return res.status(403).json({ error: 'That password is not right' });
  }
  const owned = user.memberships.filter((m) => m.role === 'OWNER').map((m) => m.householdId);
  await prisma.$transaction([
    prisma.household.deleteMany({ where: { id: { in: owned } } }),
    prisma.user.delete({ where: { id: user.id } }),
    prisma.$executeRaw`DELETE FROM "session" WHERE sess->>'userId' = ${user.id}`,
  ]);
  req.session.destroy(() => {
    res.clearCookie('sid');
    res.status(204).end();
  });
});
