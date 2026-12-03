import { rateLimit, ipKeyGenerator } from 'express-rate-limit';

const CHANGE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Other sites we trust, from ALLOWED_ORIGINS (comma-separated). In local dev
// this is the Vite page (http://localhost:5173): its proxy forwards requests
// with Host: localhost:3000, so they don't look same-site. Leave it unset in
// production, where the app and API share one address.
const allowedOrigins = new Set(
  (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
);

// The ONE route allowed to send a file instead of JSON (path is relative to
// the /api mount): POST /api/tenancies/:id/documents.
const UPLOAD_ROUTE = /^\/tenancies\/[^/]+\/documents\/?$/;

// Cross-site request protection for every change request:
// 1. The Origin header must be this site or a trusted one (blocks other sites
//    posting to us). This applies to the upload route too.
// 2. The body must be JSON (an HTML form on another site can't send JSON),
//    except multipart/form-data on the single upload route.
export function sameOriginJsonOnly(req, res, next) {
  if (!CHANGE_METHODS.has(req.method)) return next();

  const origin = req.get('origin');
  const expected = `${req.protocol}://${req.get('host')}`;
  if (origin !== expected && !allowedOrigins.has(origin)) {
    return res.status(403).json({ error: 'Bad origin' });
  }
  const isUpload =
    req.method === 'POST' && UPLOAD_ROUTE.test(req.path) && req.is('multipart/form-data');
  if (!isUpload && !req.is('application/json')) {
    return res.status(415).json({ error: 'Send JSON' });
  }
  next();
}

const isTest = process.env.NODE_ENV === 'test';

// Login, first gate: at most 50 login requests per IP in 15 minutes,
// whatever email they use. This caps how many limiter keys one IP can create.
export const loginIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isTest ? 1000 : 50,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Try again in 15 minutes.' },
});

// Only a real-looking email goes into a limiter key; anything else (not a
// string, or longer than any valid email) shares one short key. Zod rejects
// those requests straight after with a 400.
function emailForKey(email) {
  return typeof email === 'string' && email.length <= 254 ? email.toLowerCase() : '(invalid)';
}

// Login, second gate: 5 wrong passwords per email per IP in 15 minutes;
// the 6th gets 429. Successful logins don't count.
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${emailForKey(req.body?.email)}`,
  message: { error: 'Too many attempts. Try again in 15 minutes.' },
});

// Uploads: 20 per user per hour. Reading a PDF is the heaviest thing the
// server does, so this stops one account from tying it up.
export const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: isTest ? 1000 : 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `user|${req.userId ?? ipKeyGenerator(req.ip)}`,
  message: { error: 'Too many uploads. Try again in an hour.' },
});

// AI reading: 30 per user per hour. Each call uses the free Gemini quota.
export const aiLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: isTest ? 1000 : 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `ai|${req.userId ?? ipKeyGenerator(req.ip)}`,
  message: { error: 'Too many AI requests. Try again in an hour.' },
});

// Ask: 20 questions per user per day (Stage 8; the free Gemini tier is
// small). This one is NOT raised in tests: the 21st question must get 429.
// Failed requests (bad input, AI busy) don't use up a question.
export const ASK_LIMIT = 20;
export const askKey = (req) => `ask|${req.userId ?? ipKeyGenerator(req.ip)}`;
export const askLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  limit: ASK_LIMIT,
  skipFailedRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: askKey,
  message: { error: "You've asked 20 questions today, the daily limit. Try again tomorrow." },
});

// Register: 10 accounts per IP per hour (raised in tests, which make many).
export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: isTest ? 1000 : 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many accounts created. Try again later.' },
});

// Stage 11: opening or accepting invite links, 30 per IP per 15 minutes.
// Tokens are 256-bit, so this is only a guard against noise.
export const inviteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isTest ? 1000 : 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests. Try again later.' },
});

// Stage 12: data export and account deletion, 10 per IP per hour (deletion
// checks a password).
export const accountLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: isTest ? 1000 : 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests. Try again later.' },
});
