import { prisma } from '../db.js';
import { AiError, extractTerms, readLetter } from '../ai/gemini.js';
import { termsFor } from '../ai/terms.js';
import { quoteIsOnPage } from './quotes.js';
import { recalculateRules } from './recalculate.js';

/**
 * Reads a document's terms with AI (Stage 6 agreements, Stage 9 letters) and
 * replaces any earlier terms. Used by "Read with AI" and by the hourly tick.
 *
 * Only terms whose quote is really on the page they name are kept, and only
 * values that fit their type.
 * - AiBusyError: thrown as-is; the document stays NEW so it can be retried.
 * - AiError: the document is marked FAILED, then the error is thrown.
 * @returns {{ kept: number, dropped: number }}
 */
export async function readDocument(doc) {
  const pages = await prisma.page.findMany({
    where: { documentId: doc.id },
    orderBy: { number: 'asc' },
    select: { number: true, text: true },
  });
  if (pages.length === 0) throw new AiError("This document's text has been deleted, so it can't be read again.");

  let answer;
  try {
    answer = doc.kind === 'LETTER' ? await readLetter({ pages }) : await extractTerms({ pages });
  } catch (err) {
    if (err instanceof AiError) {
      await prisma.document.update({ where: { id: doc.id }, data: { status: 'FAILED' } });
    }
    throw err;
  }

  const kept = [];
  let dropped = 0;
  for (const def of termsFor(doc.kind)) {
    const a = answer[def.key];
    if (!a.found || a.value === null) continue;
    const value = def.value.safeParse(a.value);
    const page = pages.find((p) => p.number === a.page);
    if (!value.success || !page || !quoteIsOnPage(a.quote, page.text)) {
      dropped += 1; // a made-up quote, wrong page, or impossible value
      continue;
    }
    kept.push({
      documentId: doc.id,
      key: def.key,
      value: value.data,
      quote: a.quote.trim().slice(0, 800),
      page: a.page,
      confidence: a.confidence,
    });
  }

  await prisma.$transaction([
    prisma.term.deleteMany({ where: { documentId: doc.id } }),
    prisma.term.createMany({ data: kept }),
    prisma.document.update({ where: { id: doc.id }, data: { status: 'DONE', extractedAt: new Date() } }),
  ]);
  await recalculateRules(doc.tenancyId); // earlier confirmations are gone
  return { kept: kept.length, dropped };
}
