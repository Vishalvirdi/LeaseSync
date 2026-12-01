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
