import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { AiBusyError, AiError } from '../ai/gemini.js';
import { LETTER_TERMS, LOW_CONFIDENCE, TERMS, TERM_BY_KEY } from '../ai/terms.js';
import { readDocument } from '../lib/readDocument.js';
import { recalculateRules } from '../lib/recalculate.js';
import { validate } from '../lib/validate.js';
import { loadTenancy } from '../middleware/loadTenancy.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { aiLimiter } from '../middleware/security.js';

// Mounted at /api/tenancies/:tenancyId/documents/:documentId (Stage 6).
// The tenancy must be in the session's household, and the document must
// belong to that tenancy; anything else is a 404.
export const termsRouter = Router({ mergeParams: true });
termsRouter.use(requireAuth, loadTenancy);

const docParam = z.object({ documentId: z.string().min(1).max(40) });
termsRouter.use(validate(docParam, 'params'), async (req, res, next) => {
  const doc = await prisma.document.findFirst({
    where: { id: req.valid.params.documentId, tenancyId: req.tenancy.id },
  });
  if (!doc) return res.status(404).json({ error: 'Not found' });
  req.document = doc;
  next();
});

const termJson = (t) => {
  const def = TERM_BY_KEY[t.key];
  return {
    id: t.id,
    key: t.key,
    label: def?.label ?? t.key,
    kind: def?.kind ?? 'text',
    value: t.editedValue ?? t.value, // what counts now
    aiValue: t.value, // what the AI read
    edited: t.editedValue !== null,
    quote: t.quote,
    page: t.page,
    confidence: t.confidence,
    checkThis: t.confidence < LOW_CONFIDENCE,
    status: t.status,
    fillsTenancy: Boolean(def?.tenancyField),
  };
};
const orderOf = Object.fromEntries([...TERMS, ...LETTER_TERMS].map((t, i) => [t.key, i]));
const sortTerms = (terms) => [...terms].sort((a, b) => orderOf[a.key] - orderOf[b.key]);

async function documentWithTerms(documentId) {
  const doc = await prisma.document.findUnique({ where: { id: documentId }, include: { terms: true } });
  const flags = await prisma.flag.findMany({ where: { documentId }, orderBy: { createdAt: 'asc' } });
  const terms = sortTerms(doc.terms).map(termJson);
  return {
    document: {
      id: doc.id, kind: doc.kind, status: doc.status, name: doc.name, pageCount: doc.pageCount,
      fromEmail: doc.messageId !== null,
      extractedAt: doc.extractedAt?.toISOString() ?? null,
      textDeletedAt: doc.textDeletedAt?.toISOString() ?? null,
    },
    terms,
    // Letters: rule checks on the confirmed details (e.g. rent increase notice).
    flags: flags.map((f) => ({
      kind: f.kind, title: f.title, explanation: f.explanation, quote: f.quote, page: f.page,
      source: { name: f.sourceName, url: f.sourceUrl },
    })),
    progress: {
      total: terms.length,
      confirmed: terms.filter((t) => t.status === 'CONFIRMED').length,
      skipped: terms.filter((t) => t.status === 'SKIPPED').length,
    },
  };
}

// ---- The terms read from this document ----
termsRouter.get('/terms', async (req, res) => {
  res.json(await documentWithTerms(req.document.id));
});

// ---- Read the terms with AI (again) ----
// Agreements (Stage 6) and letters (Stage 9). Reading again replaces the
// earlier terms; see lib/readDocument.js.
termsRouter.post('/extract', aiLimiter, async (req, res) => {
  let result;
  try {
    result = await readDocument(req.document);
  } catch (err) {
    if (err instanceof AiBusyError) {
      // Still NEW, so the hourly tick (or the user) can try again.
      return res.status(503).json({
        error: "Google's AI is very busy right now. Your document is saved; we'll finish reading it shortly, or try again in a minute.",
        retry: true,
      });
    }
    if (err instanceof AiError) return res.status(502).json({ error: err.message });
    throw err;
  }
  res.json({ ...(await documentWithTerms(req.document.id)), dropped: result.dropped });
});

const termParam = z.object({ documentId: z.string(), termId: z.string().min(1).max(40), tenancyId: z.string() });

async function loadTerm(req, res, next) {
  const parsed = termParam.safeParse(req.params);
  const term = parsed.success
    ? await prisma.term.findFirst({ where: { id: parsed.data.termId, documentId: req.document.id } })
    : null;
  if (!term) return res.status(404).json({ error: 'Not found' });
  req.term = term;
  next();
}

// ---- Confirm (optionally with an edited value) ----
const confirmBody = z.object({ value: z.unknown().optional() }).strict();

termsRouter.post('/terms/:termId/confirm', loadTerm, validate(confirmBody), async (req, res) => {
  const term = req.term;
  const def = TERM_BY_KEY[term.key];
  if (!def) return res.status(400).json({ error: 'Unknown term' });

  let edited = null;
  if (req.valid.body.value !== undefined) {
    const checked = def.value.safeParse(req.valid.body.value);
    if (!checked.success) {
      return res.status(400).json({ error: 'Invalid input', fields: { value: [checked.error.issues[0].message] } });
    }
    edited = checked.data;
  }
  const finalValue = edited ?? term.value;

  // Copy onto the tenancy, if this term is one of its fields.
  const updates = [];
  if (def.tenancyField) {
    const t = req.tenancy;
    const freq = def.key === 'rentFrequency' ? finalValue : t.rentFrequency;
    const day = def.key === 'rentDueDay' ? finalValue : t.rentDueDay;
    if (freq === 'WEEKLY' && day > 7) {
      return res.status(400).json({
        error: def.key === 'rentDueDay'
          ? 'For weekly rent, the due day must be 1 (Monday) to 7 (Sunday).'
          : 'Set the rent due day to a weekday (1 to 7) before switching to weekly rent.',
      });
    }
    const data = { [def.tenancyField]: def.key === 'startDate' ? new Date(`${finalValue}T00:00:00Z`) : finalValue };
    updates.push(prisma.tenancy.update({ where: { id: t.id }, data }));
  }

  await prisma.$transaction([
    prisma.term.update({
      where: { id: term.id },
      data: { status: 'CONFIRMED', editedValue: edited === null ? undefined : edited },
    }),
    ...updates,
  ]);
  await recalculateRules(req.tenancy.id); // clause flags and dates may change
  res.json(await documentWithTerms(req.document.id));
});

// ---- Skip ----
termsRouter.post('/terms/:termId/skip', loadTerm, async (req, res) => {
  await prisma.term.update({ where: { id: req.term.id }, data: { status: 'SKIPPED' } });
  await recalculateRules(req.tenancy.id);
  res.json(await documentWithTerms(req.document.id));
});
