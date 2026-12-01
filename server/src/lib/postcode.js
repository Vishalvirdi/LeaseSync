import { z } from 'zod';

// UK postcode shape, e.g. "SW1A 1AA" or "M1 1AE".
export const UK_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/i;

// "sw1a1aa" → "SW1A 1AA"
export const normalisePostcode = (p) =>
  p.toUpperCase().replace(/\s+/g, '').replace(/(.{3})$/, ' $1');

// Zod field: checks the shape and stores it in the standard form.
export const postcodeField = z
  .string()
  .trim()
  .regex(UK_POSTCODE, 'Enter a UK postcode')
  .transform(normalisePostcode);

// Asks the free postcodes.io service (no key needed) whether the postcode
// really exists. Only the postcode is sent, never a name or address.
// If the service is slow or down we don't block the user: the shape check
// above has already passed. Tests never call it (NODE_ENV=test).
export async function postcodeExists(postcode) {
  if (process.env.NODE_ENV === 'test') return true;
  try {
    const res = await fetch(
      `https://api.postcodes.io/postcodes/${encodeURIComponent(postcode)}/validate`,
      { signal: AbortSignal.timeout(3000) }
    );
    if (!res.ok) return true;
    const body = await res.json();
    return body.result !== false;
  } catch {
    return true;
  }
}
