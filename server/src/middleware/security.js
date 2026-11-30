import { rateLimit, ipKeyGenerator } from 'express-rate-limit';

const CHANGE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Cross-site request protection for every change request:
// 1. The Origin header must be this site (blocks other sites posting to us).
// 2. The body must be JSON (an HTML form on another site can't send JSON).
export function sameOriginJsonOnly(req, res, next) {
  if (!CHANGE_METHODS.has(req.method)) return next();

  const origin = req.get('origin');
  const expected = `${req.protocol}://${req.get('host')}`;
  if (origin !== expected) {
    return res.status(403).json({ error: 'Bad origin' });
  }
  if (!req.is('application/json')) {
    return res.status(415).json({ error: 'Send JSON' });
  }
  next();
}

const isTest = process.env.NODE_ENV === 'test';

// Login: 5 wrong passwords per email per IP in 15 minutes; the 6th gets 429.
// Successful logins don't count.
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) =>
    `${ipKeyGenerator(req.ip)}|${String(req.body?.email ?? '').toLowerCase()}`,
  message: { error: 'Too many attempts. Try again in 15 minutes.' },
});

// Register: 10 accounts per IP per hour (raised in tests, which make many).
export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: isTest ? 1000 : 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many accounts created. Try again later.' },
});
