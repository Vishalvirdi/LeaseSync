// Is this quote really on that page? Every term the AI returns must pass,
// otherwise it's dropped (an AI can "quote" words that aren't there).
//
// Both sides are compared loosely: case, spacing and line breaks, curly vs
// straight quotes and different dashes don't matter. The words must match.

export function normaliseForMatch(s) {
  return String(s)
    .toLowerCase()
    .replace(/[‘’‚′`]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

export function quoteIsOnPage(quote, pageText) {
  const q = normaliseForMatch(quote).replace(/^["']+|["'.,;:]+$/g, '').trim();
  if (q.length < 8) return false; // too short to prove anything
  return normaliseForMatch(pageText).includes(q);
}
