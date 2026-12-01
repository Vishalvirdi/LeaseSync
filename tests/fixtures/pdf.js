// Makes small, valid, made-up text PDFs for tests: one array of lines per page.
// Hand-written (no library): a catalog, a page tree, one Helvetica font, and
// one text stream per page, with an exact byte-offset cross-reference table.

const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

export function makePdf(pages) {
  const objects = []; // index i holds object number i + 1
  const add = (body) => objects.push(body) && objects.length;

  const catalog = add(null); // filled in below
  const pageTree = add(null);
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

  const pageRefs = [];
  for (const lines of pages) {
    const text = lines.map((l, i) => `${i === 0 ? '' : 'T* '}(${esc(l)}) Tj`).join('\n');
    const stream = `BT /F1 11 Tf 14 TL 56 780 Td\n${text}\nET`;
    const content = add(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
    pageRefs.push(
      add(`<< /Type /Page /Parent ${pageTree} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`)
    );
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pageTree} 0 R >>`;
  objects[pageTree - 1] = `<< /Type /Pages /Kids [${pageRefs.map((r) => `${r} 0 R`).join(' ')}] /Count ${pageRefs.length} >>`;

  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

// A made-up 4-page agreement with real-looking clauses, for term extraction.
// `fixture` names the saved fake AI answer (tests/fixtures/ai/<fixture>.json)
// that AI_MODE=fake returns for it. Every quote in extract-good.json is copied
// from these lines.
export const TERMS_AGREEMENT_PAGES = (fixture) => [
  [
    `MADE-UP TENANCY AGREEMENT (for testing only) fixture:${fixture}`,
    'This agreement is between Pat Morgan (the Landlord) and Sam Taylor (the Tenant).',
    '1.1 The tenancy starts on 1 June 2026 and is for a fixed term of 12 months.',
  ],
  [
    '2.1 The Tenant will pay rent of 1,150 pounds per calendar month.',
    '2.2 The rent is due in advance on the 1st day of each month.',
    '2.3 The Landlord may review the rent once in each year of the tenancy.',
  ],
  [
    '3.1 The Tenant will pay a deposit of 1,326 pounds before moving in.',
    '3.2 The deposit will be protected with the Deposit Protection Service.',
    "3.3 The Tenant may end the tenancy by giving at least two months' notice in writing.",
  ],
  [
    '4.1 The Landlord is responsible for repairs to the structure, the boiler and the heating.',
    '4.2 The Tenant pays for gas, electricity, water and broadband.',
    '4.3 The Tenant is responsible for paying council tax.',
    '4.4 The Tenant must keep the garden neat and tidy.',
    "4.5 No pets may be kept without the Landlord's written permission.",
    "4.6 Either party may end the tenancy after six months by giving two months' notice.",
  ],
];
export const makeTermsAgreement = (fixture = 'extract-good') => makePdf(TERMS_AGREEMENT_PAGES(fixture));

// A made-up tenancy agreement with `count` pages. Page 3 holds the rent and
// bank details (made up) so redaction can be tested.
export function makeAgreement(count = 12, { tenant = 'Sam Taylor', landlord = 'Pat Morgan' } = {}) {
  const pages = [];
  for (let n = 1; n <= count; n++) {
    const lines = [`MADE-UP TENANCY AGREEMENT - page ${n} of ${count}`];
    if (n === 1) {
      lines.push(`This agreement is between ${landlord} (the Landlord) and ${tenant} (the Tenant).`);
      lines.push('Property: Flat 2, 34 Example Road, London N5 1AA.');
      lines.push('Landlord email: pat.morgan@example.com  Phone: 07700 900123');
    } else if (n === 3) {
      lines.push('3.1 The rent is GBP 1,150 per calendar month, due on the 1st.');
      lines.push('3.2 Pay by standing order to sort code 12-34-56, account number 12345678.');
      lines.push(`3.3 ${tenant} must pay the rent to ${landlord}.`);
    } else {
      lines.push(`Clause ${n}.1 Made-up wording for testing only.`);
    }
    pages.push(lines);
  }
  return makePdf(pages);
}
