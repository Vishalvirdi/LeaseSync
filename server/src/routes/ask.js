import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { AiBusyError, AiError, askTenancy } from '../ai/gemini.js';
import { quoteIsOnPage } from '../lib/quotes.js';
import { validate } from '../lib/validate.js';
import { loadTenancy } from '../middleware/loadTenancy.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { ASK_LIMIT, askKey, askLimiter } from '../middleware/security.js';

// Stage 8: "Ask your tenancy". Mounted at /api/tenancies/:tenancyId/ask.
// The whole (redacted) agreement and the question go to the AI in one prompt
// (no vector database). Every quote must really be on the page it names.
// Questions and answers are NOT stored or logged.
export const askRouter = Router({ mergeParams: true });
askRouter.use(requireAuth, loadTenancy);

export const NOT_FOUND_ANSWER = "I couldn't find that in your agreement.";

// The tenancy's agreements, newest first (letters can't be asked about yet).
const agreementsOf = (tenancyId) =>
  prisma.document.findMany({
    where: { tenancyId, kind: 'AGREEMENT', pageCount: { gt: 0 } },
    orderBy: { receivedAt: 'desc' },
    select: { id: true, name: true, pageCount: true },
  });

async function questionsLeft(req) {
  const used = (await askLimiter.getKey(askKey(req)))?.totalHits ?? 0;
  return Math.max(0, ASK_LIMIT - used);
}

// ---- What can be asked about, and how many questions are left today ----
askRouter.get('/', async (req, res) => {
  res.json({ agreements: await agreementsOf(req.tenancy.id), limit: ASK_LIMIT, left: await questionsLeft(req) });
});

// ---- Ask a question ----
const askBody = z.object({
  question: z.string().trim().min(3, 'Type a question').max(500, 'Keep it under 500 characters'),
  documentId: z.string().min(1).max(40).optional(),
}).strict();

// Input is checked first, so a bad request doesn't use up a question.
askRouter.post('/', validate(askBody), askLimiter, async (req, res) => {
  const { question, documentId } = req.valid.body;
  const agreements = await agreementsOf(req.tenancy.id);
  const doc = documentId ? agreements.find((d) => d.id === documentId) : agreements[0];
  if (documentId && !doc) return res.status(404).json({ error: 'Not found' });
  if (!doc) return res.status(400).json({ error: 'Upload your tenancy agreement first, then ask about it.' });

  const pages = await prisma.page.findMany({
    where: { documentId: doc.id },
    orderBy: { number: 'asc' },
    select: { number: true, text: true },
  });

  let answer;
  try {
    answer = await askTenancy({ pages, question });
  } catch (err) {
    if (err instanceof AiBusyError) {
      return res.status(503).json({ error: "Google's AI is very busy right now. Try your question again in a minute.", retry: true });
    }
    if (err instanceof AiError) return res.status(502).json({ error: err.message });
    throw err;
  }

  // Keep only quotes that are really on the page they name.
  const quotes = (answer.found ? answer.quotes : [])
    .filter((q) => quoteIsOnPage(q.text, pages.find((p) => p.number === q.page)?.text ?? ''))
    .map((q) => ({ page: q.page, text: q.text.trim() }));
  const found = quotes.length > 0 && answer.answer.trim() !== '';

  // The limiter has already counted this question (it's only handed back if
  // the request fails).
  const left = await questionsLeft(req);
  res.json({
    found,
    answer: found ? answer.answer.trim() : NOT_FOUND_ANSWER,
    quotes: found ? quotes : [],
    document: doc,
    limit: ASK_LIMIT,
    left,
  });
});
