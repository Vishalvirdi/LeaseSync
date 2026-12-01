import { extractText, getDocumentProxy } from 'unpdf';

// What a file really is, from its first bytes. The name and the browser's
// "type" can be faked (e.g. virus.exe renamed to lease.pdf), the bytes can't.
export function detectType(buffer) {
  const b = buffer;
  if (b.length >= 5 && b.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (
    b.length >= 8 &&
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  ) return 'png';
  return null;
}

export class PdfError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code; // 'UNREADABLE' | 'TOO_MANY_PAGES'
  }
}

/**
 * The text of each page, in memory only. Throws PdfError if the PDF can't be
 * opened (broken or password-protected) or has more than maxPages pages.
 */
export async function pdfPages(buffer, { maxPages }) {
  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(buffer));
  } catch {
    throw new PdfError('UNREADABLE', "We couldn't open that PDF. Is it password-protected or damaged?");
  }
  try {
    if (pdf.numPages > maxPages) {
      throw new PdfError('TOO_MANY_PAGES', `That PDF has ${pdf.numPages} pages. The limit is ${maxPages}.`);
    }
    const { text } = await extractText(pdf, { mergePages: false });
    return text;
  } catch (err) {
    if (err instanceof PdfError) throw err;
    throw new PdfError('UNREADABLE', "We couldn't read the text in that PDF.");
  } finally {
    await pdf.destroy?.();
  }
}

// A PDF whose pages have almost no text is a scan (photos of pages).
export const looksScanned = (pages) =>
  pages.reduce((n, p) => n + p.replace(/\s/g, '').length, 0) < 20 * pages.length;
