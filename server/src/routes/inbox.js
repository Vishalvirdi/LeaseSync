import { Router } from 'express';
import { prisma } from '../db.js';
import { inboxAddress, newInboxToken } from '../lib/email.js';
import { loadTenancy } from '../middleware/loadTenancy.js';
import { requireAuth } from '../middleware/requireAuth.js';

// Stage 9: the tenancy's private forwarding address.
// Mounted at /api/tenancies/:tenancyId/inbox.
export const inboxRouter = Router({ mergeParams: true });
inboxRouter.use(requireAuth, loadTenancy);

const json = (token) => {
  const address = inboxAddress(token);
  return { enabled: address !== null, address };
};

// The address, created the first time it's asked for.
inboxRouter.get('/', async (req, res) => {
  let token = req.tenancy.inboxToken;
  if (!token) {
    token = newInboxToken();
    await prisma.tenancy.update({ where: { id: req.tenancy.id }, data: { inboxToken: token } });
  }
  res.json(json(token));
});

// A new address: emails to the old one are ignored from now on.
inboxRouter.post('/new', async (req, res) => {
  const token = newInboxToken();
  await prisma.tenancy.update({ where: { id: req.tenancy.id }, data: { inboxToken: token } });
  res.json(json(token));
});
