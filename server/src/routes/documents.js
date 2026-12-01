import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { prisma } from '../db.js';
import { detectType, looksScanned, pdfPages, PdfError } from '../lib/files.js';
import { parseNames, redact } from '../lib/redact.js';
import { validate } from '../lib/validate.js';
import { loadTenancy } from '../middleware/loadTenancy.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { uploadLimiter } from '../middleware/security.js';

// Mounted at /api/tenancies/:tenancyId/documents.
export const documentsRouter = Router({ mergeParams: true });
documentsRouter.use(requireAuth, loadTenancy);

export const LIMITS = {
  fileBytes: 10 * 1024 * 1024, // 10 MB per file
  pdfPages: 60,
  photos: 20,
};

// Files stay in memory and are never written to disk. Busboy (inside multer)
// stops reading as soon as a limit is hit.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LIMITS.fileBytes, files: LIMITS.photos, fields: 5, fieldSize: 2000, parts: 30 },
  defParamCharset: 'utf8',
});

function receiveFiles(req, res, next) {
  upload.array('files', LIMITS.photos)(req, res, (err) => {
    if (!err) return next();
    const messages = {
      LIMIT_FILE_SIZE: 'Each file must be 10 MB or smaller.',
      LIMIT_FILE_COUNT: `Upload at most ${LIMITS.photos} photos.`,
      LIMIT_UNEXPECTED_FILE: `Upload at most ${LIMITS.photos} photos, in the "files" field.`,
    };
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    res.status(status).json({ error: messages[err.code] ?? 'That upload could not be read.' });
  });
}

const uploadFields = z.object({
  kind: z.enum(['AGREEMENT', 'LETTER']).default('AGREEMENT'),
  names: z.string().max(600).optional(),
});

// "Flat_2 lease (Sam Taylor).pdf" → redacted, no path parts, at most 120 chars.
function safeName(original, names) {
  const base = String(original ?? 'document').split(/[\\/]/).pop() || 'document';
  return redact(base, { names }).replace(/\s+/g, ' ').slice(0, 120) || 'document';
}

const documentJson = (d) => ({
  id: d.id,
  kind: d.kind,
  status: d.status,
  name: d.name,
  pageCount: d.pageCount,
  receivedAt: d.receivedAt.toISOString(),
});

// ---- Upload: one PDF, or up to 20 photos of pages ----
documentsRouter.post('/', uploadLimiter, receiveFiles, async (req, res) => {
  const fields = uploadFields.safeParse(req.body ?? {});
  if (!fields.success) return res.status(400).json({ error: 'Invalid input' });
  const files = req.files ?? [];
  if (files.length === 0) return res.status(400).json({ error: 'Choose a PDF or photos to upload.' });

  const types = files.map((f) => detectType(f.buffer));
  if (types.some((t) => t === null)) {
    return res.status(400).json({ error: 'Only PDF, JPEG or PNG files can be uploaded.' });
  }

  if (types.includes('pdf')) {
    if (files.length > 1) {
      return res.status(400).json({ error: 'Upload one PDF at a time, without photos.' });
    }
  } else {
    // Photos: checked above, but they can only be read by AI (next stage).
    // Nothing is stored.
    return res.status(422).json({
      error: "Photos of pages can be read once AI reading arrives. For now, please upload a PDF with selectable text.",
    });
  }

  let rawPages;
  try {
    rawPages = await pdfPages(files[0].buffer, { maxPages: LIMITS.pdfPages });
  } catch (err) {
    if (err instanceof PdfError) return res.status(400).json({ error: err.message });
    throw err;
  }
  if (rawPages.length === 0) return res.status(400).json({ error: 'That PDF has no pages.' });
  if (looksScanned(rawPages)) {
    return res.status(422).json({
      error: 'That PDF looks like a scan (pictures of pages). Scans can be read once AI reading arrives.',
    });
  }

  // Redact BEFORE saving. Names: the account holder first, then any typed in.
  // The typed names are used only here and never stored.
  const user = await prisma.user.findUnique({ where: { id: req.userId }, select: { name: true } });
  const names = [user?.name ?? '', ...parseNames(fields.data.names)].filter(Boolean);
  const pages = rawPages.map((text, i) => ({ number: i + 1, text: redact(text, { names }) }));

  const doc = await prisma.document.create({
    data: {
      tenancyId: req.tenancy.id,
      kind: fields.data.kind,
      status: 'NEW',
      name: safeName(files[0].originalname, names),
      pageCount: pages.length,
      pages: { create: pages },
    },
  });
  res.status(201).json({ document: documentJson(doc) });
});

// ---- List ----
documentsRouter.get('/', async (req, res) => {
  const docs = await prisma.document.findMany({
    where: { tenancyId: req.tenancy.id },
    orderBy: { receivedAt: 'desc' },
  });
  res.json({ documents: docs.map(documentJson) });
});

const docParam = z.object({ documentId: z.string().min(1).max(40) });

// ---- One document with its (redacted) pages ----
documentsRouter.get('/:documentId', validate(docParam, 'params'), async (req, res) => {
  const doc = await prisma.document.findFirst({
    where: { id: req.valid.params.documentId, tenancyId: req.tenancy.id },
    include: { pages: { orderBy: { number: 'asc' }, select: { number: true, text: true } } },
  });
  if (!doc) return res.status(404).json({ error: 'Not found' });
  res.json({ document: documentJson(doc), pages: doc.pages });
});

// ---- Delete (its pages go too) ----
documentsRouter.delete('/:documentId', validate(docParam, 'params'), async (req, res) => {
  const { count } = await prisma.document.deleteMany({
    where: { id: req.valid.params.documentId, tenancyId: req.tenancy.id },
  });
  if (count === 0) return res.status(404).json({ error: 'Not found' });
  res.status(204).end();
});
