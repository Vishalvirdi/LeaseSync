import { prisma } from '../db.js';

// Blocks logged-out users. Routes after this can trust req.householdId,
// because it comes from the server-side session, never from the request.
//
// Stage 11: the membership is checked on EVERY request, so a flatmate who is
// removed loses access at once. Their session then moves to another household
// they belong to (their own), where the removed household's tenancy is a 404.
// req.role is the user's role in the current household (OWNER or MEMBER).
export async function requireAuth(req, res, next) {
  const { userId, householdId } = req.session ?? {};
  if (!userId || !householdId) {
    return res.status(401).json({ error: 'Please log in' });
  }
  let membership = await prisma.membership.findUnique({
    where: { userId_householdId: { userId, householdId } },
    select: { householdId: true, role: true },
  });
  if (!membership) {
    membership = await prisma.membership.findFirst({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: { householdId: true, role: true },
    });
    if (!membership) return res.status(401).json({ error: 'Please log in' });
    req.session.householdId = membership.householdId;
  }
  req.userId = userId;
  req.householdId = membership.householdId;
  req.role = membership.role;
  next();
}
