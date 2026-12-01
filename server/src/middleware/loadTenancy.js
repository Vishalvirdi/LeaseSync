import { z } from 'zod';
import { prisma } from '../db.js';

const tenancyParam = z.object({ tenancyId: z.string().min(1).max(40) });

// For routes under /api/tenancies/:tenancyId. Loads the tenancy ONLY if it
// belongs to the session's household; anything else is a 404 (we don't say
// whether it exists). Use after requireAuth, on a Router({ mergeParams: true }).
export async function loadTenancy(req, res, next) {
  const parsed = tenancyParam.safeParse(req.params);
  if (!parsed.success) return res.status(404).json({ error: 'Not found' });
  const tenancy = await prisma.tenancy.findFirst({
    where: { id: parsed.data.tenancyId, householdId: req.householdId },
  });
  if (!tenancy) return res.status(404).json({ error: 'Not found' });
  req.tenancy = tenancy;
  next();
}
