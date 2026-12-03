import { Router } from 'express';
import argon2 from 'argon2';
import { z } from 'zod';
import { prisma } from '../db.js';
import { validate } from '../lib/validate.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { accountLimiter } from '../middleware/security.js';
import { collectUserData } from '../lib/exportData.js';
import { exportPdf } from '../lib/exportPdf.js';

// Stage 12: "Download my data" and "Delete account" (Settings → Privacy).
export const accountRouter = Router();
accountRouter.use(requireAuth);

// "Download my data" (Stage 12): a PDF to read, and the same data as JSON
// (machine-readable, for UK GDPR data portability). See lib/exportData.js.
const stamp = () => new Date().toISOString().slice(0, 10);

accountRouter.get('/export', accountLimiter, async (req, res) => {
  const data = await collectUserData(req.userId);
  if (!data) return res.status(401).json({ error: 'Please log in' });
  res.set('Content-Disposition', `attachment; filename="leasesync-data-${stamp()}.json"`);
  res.set('Cache-Control', 'no-store');
  res.json(data);
});

accountRouter.get('/export.pdf', accountLimiter, async (req, res) => {
  const data = await collectUserData(req.userId);
  if (!data) return res.status(401).json({ error: 'Please log in' });
  const pdf = await exportPdf(data);
  res.set('Content-Type', 'application/pdf');
  res.set('Content-Disposition', `attachment; filename="leasesync-data-${stamp()}.pdf"`);
  res.set('Cache-Control', 'no-store');
  res.send(pdf);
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
