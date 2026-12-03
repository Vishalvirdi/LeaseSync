import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { validate } from '../lib/validate.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { mailMode } from '../lib/mail.js';

// Stage 10: the user's own settings. Reminders belong to the user (not the
// household): each person chooses their own emails.
export const settingsRouter = Router();
settingsRouter.use(requireAuth);

const reminderSelect = { remind7Days: true, remind1Day: true, remindRentDay: true };
const toReminders = (u) => ({ sevenDays: u.remind7Days, oneDay: u.remind1Day, rentDay: u.remindRentDay });

settingsRouter.get('/', async (req, res) => {
  const user = await prisma.user.findFirst({
    where: { id: req.userId, memberships: { some: { householdId: req.householdId } } },
    select: { email: true, ...reminderSelect },
  });
  if (!user) return res.status(401).json({ error: 'Please log in' });
  res.json({ email: user.email, reminders: toReminders(user), mailOn: mailMode() === 'smtp' });
});

const remindersBody = z.object({
  sevenDays: z.boolean(),
  oneDay: z.boolean(),
  rentDay: z.boolean(),
}).strict();

settingsRouter.put('/reminders', validate(remindersBody), async (req, res) => {
  const { sevenDays, oneDay, rentDay } = req.valid.body;
  const user = await prisma.user.update({
    where: { id: req.userId },
    data: { remind7Days: sevenDays, remind1Day: oneDay, remindRentDay: rentDay },
    select: reminderSelect,
  });
  res.json({ reminders: toReminders(user) });
});
