import { Router } from 'express';
import { z } from 'zod';
import { ingestEmail } from '../lib/email.js';
import { validate } from '../lib/validate.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { outboxFor } from '../lib/mail.js';
import { prisma } from '../db.js';

// Stage 9, TESTS ONLY: POST /api/test/inbound { eml } saves an email as if it
// had arrived in the Gmail inbox. app.js mounts this only when NODE_ENV=test.
export const testInboundRouter = Router();

const body = z.object({ eml: z.string().min(1).max(5_000_000) }).strict();

testInboundRouter.post('/inbound', validate(body), async (req, res) => {
  res.json(await ingestEmail(req.valid.body.eml));
});

// Stage 10, TESTS ONLY: the reminder emails "sent" (MAIL_MODE=console) to the
// logged-in user.
testInboundRouter.get('/outbox', requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.userId }, select: { email: true } });
  res.json({ emails: user ? outboxFor(user.email) : [] });
});
