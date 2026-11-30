// Blocks logged-out users. Routes after this can trust req.householdId,
// because it comes from the server-side session, never from the request.
export function requireAuth(req, res, next) {
  const { userId, householdId } = req.session ?? {};
  if (!userId || !householdId) {
    return res.status(401).json({ error: 'Please log in' });
  }
  req.userId = userId;
  req.householdId = householdId;
  next();
}
