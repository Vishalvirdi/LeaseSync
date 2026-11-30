import { Router } from 'express';
import argon2 from 'argon2';
import { z } from 'zod';
import { prisma } from '../db.js';
import { validate } from '../lib/validate.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { loginIpLimiter, loginLimiter, registerLimiter } from '../middleware/security.js';

export const authRouter = Router();

const credentials = z.object({
  email: z.email().max(254).transform((e) => e.toLowerCase()),
  password: z.string().min(10, 'At least 10 characters').max(200),
});

// Starts a fresh session (new ID) so an old session ID can't be reused.
function startSession(req, user, householdId) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = user.id;
      req.session.householdId = householdId;
      req.session.save((err2) => (err2 ? reject(err2) : resolve()));
    });
  });
}

// Register: creates the user, their household, and makes them its OWNER.
authRouter.post('/register', registerLimiter, validate(credentials), async (req, res) => {
  const { email, password } = req.valid.body;

  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) {
    return res.status(409).json({ error: 'That email is already registered' });
  }

  const passwordHash = await argon2.hash(password);
  let user;
  try {
    user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        memberships: {
          create: { role: 'OWNER', household: { create: { name: 'My household' } } },
        },
      },
      include: { memberships: true },
    });
  } catch (err) {
    // Two sign-ups with the same email at the same moment: the database's
    // unique rule (P2002) catches the second one.
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'That email is already registered' });
    }
    throw err;
  }

  await startSession(req, user, user.memberships[0].householdId);
  res.status(201).json({ user: { id: user.id, email: user.email } });
});

authRouter.post('/login', loginIpLimiter, loginLimiter, validate(credentials), async (req, res) => {
  const { email, password } = req.valid.body;

  const user = await prisma.user.findUnique({
    where: { email },
    include: { memberships: { orderBy: { createdAt: 'asc' }, take: 1 } },
  });
  // Same message whether the email or the password is wrong.
  const ok = user && (await argon2.verify(user.passwordHash, password));
  if (!ok || user.memberships.length === 0) {
    return res.status(401).json({ error: 'Wrong email or password' });
  }

  await startSession(req, user, user.memberships[0].householdId);
  res.json({ user: { id: user.id, email: user.email } });
});

authRouter.post('/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('sid');
    res.status(204).end();
  });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  // Also check the user still belongs to the session's household.
  const user = await prisma.user.findFirst({
    where: { id: req.userId, memberships: { some: { householdId: req.householdId } } },
    select: { id: true, email: true },
  });
  if (!user) return res.status(401).json({ error: 'Please log in' });
  res.json({ user });
});
