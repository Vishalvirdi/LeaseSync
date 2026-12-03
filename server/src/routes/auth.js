import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import { z } from 'zod';
import { prisma } from '../db.js';
import { validate } from '../lib/validate.js';
import { postcodeExists, postcodeField } from '../lib/postcode.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { loginIpLimiter, loginLimiter, registerLimiter } from '../middleware/security.js';

export const authRouter = Router();

const emailField = z.email().max(254).transform((e) => e.toLowerCase());

// Login only checks the password is present: the strength rules below are
// for new passwords, and older accounts must still be able to log in.
const credentials = z.object({
  email: emailField,
  password: z.string().min(1, 'Enter your password').max(200),
});

// New passwords: 10+ characters mixing lowercase, uppercase, a number and a
// special character. The client shows the same list as a live checklist.
const strongPassword = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(200)
  .regex(/[a-z]/, 'Add a lowercase letter')
  .regex(/[A-Z]/, 'Add a capital letter')
  .regex(/[0-9]/, 'Add a number')
  .regex(/[^A-Za-z0-9]/, 'Add a special character, like ! or #');

const registration = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(80),
  email: emailField,
  password: strongPassword,
  // Optional: a blank box counts as "not given". No full address is ever stored.
  postcode: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    postcodeField.optional()
  ),
});

// A real argon2 hash of a random password, made once, for logins with an
// unknown email (it never matches).
let dummy;
const dummyHash = () => (dummy ??= argon2.hash(randomBytes(32).toString('hex')));

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, postcode: u.postcode });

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
authRouter.post('/register', registerLimiter, validate(registration), async (req, res) => {
  const { name, email, password, postcode } = req.valid.body;

  if (postcode && !(await postcodeExists(postcode))) {
    return res.status(400).json({
      error: 'Invalid input',
      fields: { postcode: ["We couldn't find that postcode"] },
    });
  }

  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) {
    return res.status(409).json({ error: 'That email is already registered' });
  }

  const passwordHash = await argon2.hash(password);
  let user;
  try {
    user = await prisma.user.create({
      data: {
        name,
        postcode: postcode ?? null,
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
  res.status(201).json({ user: { ...publicUser(user), role: 'OWNER' } });
});

authRouter.post('/login', loginIpLimiter, loginLimiter, validate(credentials), async (req, res) => {
  const { email, password } = req.valid.body;

  const user = await prisma.user.findUnique({
    where: { email },
    // Stage 11: the household joined most recently (a flatmate lands in the
    // shared one). Settings can switch.
    include: { memberships: { orderBy: { createdAt: 'desc' }, take: 1 } },
  });
  // Same message whether the email or the password is wrong.
  // Stage 12: always run argon2, even for an unknown email, so the response
  // time doesn't reveal which emails have accounts.
  const ok = await argon2.verify(user?.passwordHash ?? (await dummyHash()), password);
  if (!ok || user.memberships.length === 0) {
    return res.status(401).json({ error: 'Wrong email or password' });
  }

  await startSession(req, user, user.memberships[0].householdId);
  res.json({ user: { ...publicUser(user), role: user.memberships[0].role } });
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
    select: { id: true, name: true, email: true, postcode: true },
  });
  if (!user) return res.status(401).json({ error: 'Please log in' });
  res.json({ user: { ...user, role: req.role } }); // role in the current household
});
