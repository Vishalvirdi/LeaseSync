import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { validate } from '../lib/validate.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { inviteLimiter } from '../middleware/security.js';

// Stage 11: shared tenancy for joint tenants. Flatmates join the same
// household as MEMBERs and see its tenancies, terms, dates and Ask. Only the
// OWNER can invite, remove members or delete a tenancy.
export const householdRouter = Router();
export const invitesRouter = Router();

const INVITE_DAYS = 7;
const MAX_OPEN_INVITES = 10;

export const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const appUrl = (req) => (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
const firstName = (name) => (name || '').trim().split(/\s+/)[0] || 'Someone';

// "Sam's household": named after its owner (all households are called
// "My household" in the database).
export async function householdLabel(householdId) {
  const owner = await prisma.membership.findFirst({
    where: { householdId, role: 'OWNER' },
    orderBy: { createdAt: 'asc' },
    select: { user: { select: { name: true } } },
  });
  return `${firstName(owner?.user.name)}'s household`;
}

const ownerOnly = (req, res, next) =>
  req.role === 'OWNER' ? next() : res.status(403).json({ error: 'Only the household owner can do this' });

householdRouter.use(requireAuth);

// The current household: members, open invites (owner only) and every
// household the user belongs to (for the switcher).
householdRouter.get('/', async (req, res) => {
  const [members, mine] = await Promise.all([
    prisma.membership.findMany({
      where: { householdId: req.householdId },
      orderBy: { createdAt: 'asc' },
      select: { role: true, createdAt: true, user: { select: { id: true, name: true, email: true } } },
    }),
    prisma.membership.findMany({
      where: { userId: req.userId },
      orderBy: { createdAt: 'asc' },
      select: { householdId: true, role: true },
    }),
  ]);
  const invites = req.role === 'OWNER'
    ? await prisma.invite.findMany({
        where: { householdId: req.householdId, usedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'asc' },
        select: { id: true, expiresAt: true, createdAt: true },
      })
    : [];
  const households = await Promise.all(mine.map(async (m) => ({
    id: m.householdId,
    name: await householdLabel(m.householdId),
    role: m.role,
    current: m.householdId === req.householdId,
  })));
  res.json({
    name: await householdLabel(req.householdId),
    role: req.role,
    members: members.map((m) => ({
      id: m.user.id, name: m.user.name, email: m.user.email, role: m.role,
      joinedAt: m.createdAt, you: m.user.id === req.userId,
    })),
    invites,
    households,
  });
});

// A new invite link. Shown once: only its hash is stored.
householdRouter.post('/invites', ownerOnly, async (req, res) => {
  const open = await prisma.invite.count({
    where: { householdId: req.householdId, usedAt: null, expiresAt: { gt: new Date() } },
  });
  if (open >= MAX_OPEN_INVITES) {
    return res.status(429).json({ error: `You have ${MAX_OPEN_INVITES} open invites. Cancel one first.` });
  }
  const token = randomBytes(32).toString('base64url'); // 43 characters
  const invite = await prisma.invite.create({
    data: {
      householdId: req.householdId,
      createdById: req.userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
    },
    select: { id: true, expiresAt: true },
  });
  res.status(201).json({ invite, url: `${appUrl(req)}/join/${token}` });
});

const idParam = z.object({ id: z.string().min(1).max(40) });

householdRouter.delete('/invites/:id', ownerOnly, validate(idParam, 'params'), async (req, res) => {
  const { count } = await prisma.invite.deleteMany({
    where: { id: req.valid.params.id, householdId: req.householdId, usedAt: null },
  });
  if (!count) return res.status(404).json({ error: 'Not found' });
  res.status(204).end();
});

// Remove a flatmate. The owner can't remove themselves.
householdRouter.delete('/members/:id', ownerOnly, validate(idParam, 'params'), async (req, res) => {
  if (req.valid.params.id === req.userId) {
    return res.status(400).json({ error: "You can't remove yourself" });
  }
  const { count } = await prisma.membership.deleteMany({
    where: { userId: req.valid.params.id, householdId: req.householdId, role: 'MEMBER' },
  });
  if (!count) return res.status(404).json({ error: 'Not found' });
  res.status(204).end();
});

// A member leaves the household and goes back to their own.
householdRouter.post('/leave', async (req, res) => {
  if (req.role === 'OWNER') return res.status(400).json({ error: "The owner can't leave their own household" });
  await prisma.membership.deleteMany({ where: { userId: req.userId, householdId: req.householdId } });
  const next = await prisma.membership.findFirst({
    where: { userId: req.userId },
    orderBy: { createdAt: 'asc' },
    select: { householdId: true },
  });
  req.session.householdId = next?.householdId;
  res.status(204).end();
});

const switchBody = z.object({ householdId: z.string().min(1).max(40) }).strict();

householdRouter.post('/switch', validate(switchBody), async (req, res) => {
  const m = await prisma.membership.findUnique({
    where: { userId_householdId: { userId: req.userId, householdId: req.valid.body.householdId } },
  });
  if (!m) return res.status(404).json({ error: 'Not found' });
  req.session.householdId = m.householdId;
  res.status(204).end();
});

// ---- Opening an invite link (/join/<token>) ----

const tokenParam = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });

// 404 unknown, 410 used or expired.
async function findInvite(token) {
  const invite = await prisma.invite.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!invite) return { status: 404, error: 'This invite link is not valid.' };
  if (invite.usedAt || invite.expiresAt <= new Date()) {
    return { status: 410, error: 'This invite link has expired or was already used. Ask for a new one.' };
  }
  return { invite };
}

// Anyone with the link can see who invited them (no login needed).
invitesRouter.get('/:token', inviteLimiter, validate(tokenParam, 'params'), async (req, res) => {
  const found = await findInvite(req.valid.params.token);
  if (!found.invite) return res.status(found.status).json({ error: found.error });
  res.json({ household: await householdLabel(found.invite.householdId), expiresAt: found.invite.expiresAt });
});

// Join: the logged-in user becomes a MEMBER and switches to the household.
invitesRouter.post('/:token/accept', inviteLimiter, requireAuth, validate(tokenParam, 'params'), async (req, res) => {
  const found = await findInvite(req.valid.params.token);
  if (!found.invite) return res.status(found.status).json({ error: found.error });
  const { invite } = found;

  const already = await prisma.membership.findUnique({
    where: { userId_householdId: { userId: req.userId, householdId: invite.householdId } },
  });
  if (already) return res.status(409).json({ error: "You're already in this household." });

  // Use the invite and join in one transaction. Marking it used only if it's
  // still unused means two people can't both use one link.
  const joined = await prisma.$transaction(async (tx) => {
    const { count } = await tx.invite.updateMany({
      where: { id: invite.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (!count) return false;
    await tx.membership.create({ data: { userId: req.userId, householdId: invite.householdId, role: 'MEMBER' } });
    return true;
  });
  if (!joined) return res.status(410).json({ error: 'This invite link was already used. Ask for a new one.' });

  req.session.householdId = invite.householdId;
  res.json({ household: await householdLabel(invite.householdId) });
});
