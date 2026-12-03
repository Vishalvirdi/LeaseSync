// "Download my data" as a PDF. The only file that imports pdfkit.
// Takes the object from lib/exportData.js and lays it out as a readable
// report: a cover with the account, then each household, tenancy, key date,
// check and document (terms and redacted page text). A4, teal headings,
// tables that break across pages, and "Page X of Y" on every page.
import PDFDocument from 'pdfkit';
import { TERM_BY_KEY } from '../ai/terms.js';

const TEAL = '#0f766e';
const TEAL_LIGHT = '#f0fdfa';
const INK = '#0f172a';
const MUTED = '#64748b';
const LINE = '#e2e8f0';
const STRIPE = '#f8fafc';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const KEY_DATE_KINDS = {
  RENT_DUE: 'Rent', INSPECTION: 'Inspection', GAS_SAFETY: 'Gas safety', NOTICE_BY: 'Notice deadline',
  RENT_INCREASE_EARLIEST: 'Rent increase', OTHER: 'Other',
};
const SOURCES_LABEL = { MANUAL: 'Added by you', RULE: 'Worked out by the rules', LETTER: 'From a letter', TERM: 'From your agreement' };
const LETTER_KIND_LABELS = {
  RENT_INCREASE: 'Rent increase notice', INSPECTION: 'Inspection visit', GAS_SAFETY: 'Gas safety visit',
  REPAIR: 'Repair', OTHER: 'Something else',
};
const STATUS = { CONFIRMED: 'Confirmed', SKIPPED: 'Skipped', PENDING: 'Not checked yet' };

// The built-in PDF fonts only cover Western European characters. Swap the
// common typographic ones for plain equivalents and mark anything else.
function clean(value) {
  return String(value ?? '')
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/…/g, '...')
    .replace(/•/g, '-')
    .replace(/€/g, 'EUR ')
    .replace(/[  -​ ]/g, ' ')
    .replace(/[^\n\t -~¡-ÿ]/g, '?');
}

const isoDay = (v) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : null);
function longDate(v) {
  const d = isoDay(v);
  if (!d) return '-';
  const [y, m, day] = d.split('-').map(Number);
  return `${day} ${MONTHS[m - 1]} ${y}`;
}
const money = (p) => (p == null ? '-' : `£${(p / 100).toLocaleString('en-GB', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 })}`);
const ordinal = (n) => `${n}${[11, 12, 13].includes(n % 100) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const yesNo = (b) => (b ? 'Yes' : 'No');
const titleCase = (s) => (s ? s.charAt(0) + s.slice(1).toLowerCase() : '-');

function termValue(key, value) {
  if (value == null) return '-';
  const kind = TERM_BY_KEY[key]?.kind;
  if (kind === 'money') return money(value);
  if (kind === 'date') return longDate(value);
  if (kind === 'yesno') return yesNo(value);
  if (kind === 'choice') return titleCase(value);
  if (kind === 'letterKind') return LETTER_KIND_LABELS[value] ?? value;
  return String(value);
}

/** Builds the PDF and resolves with its bytes. */
export function exportPdf(data) {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 56, bottom: 64, left: 50, right: 50 },
    bufferPages: true, // to write "Page X of Y" at the end
    info: { Title: 'LeaseSync: your data', Author: 'LeaseSync', Subject: 'Everything LeaseSync holds about you' },
  });
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  const ensure = (h) => { if (doc.y + h > bottom()) doc.addPage(); };

  // ---- Building blocks ----
  function heading(text, size, color = INK, gap = 8) {
    ensure(size + 30);
    doc.moveDown(0.6).font('Helvetica-Bold').fontSize(size).fillColor(color).text(clean(text), left, doc.y, { width });
    doc.moveDown(gap / size);
  }
  function rule(color = LINE) {
    doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(0.7).strokeColor(color).stroke();
    doc.moveDown(0.5);
  }
  function para(text, { size = 10, color = INK, font = 'Helvetica', gap = 0.4 } = {}) {
    doc.font(font).fontSize(size).fillColor(color).text(clean(text), left, doc.y, { width });
    doc.moveDown(gap);
  }
  function note(text) {
    para(text, { size: 9, color: MUTED });
  }

  // A table: header row shaded, rows striped, cells wrap, and it continues
  // on the next page (with the header again) when it runs out of room.
  function table(columns, rows, { size = 9 } = {}) {
    const pad = 5;
    const widths = columns.map((c) => c.width * width);
    const rowHeight = (cells, font) => {
      doc.font(font).fontSize(size);
      return Math.max(...cells.map((c, i) => doc.heightOfString(clean(c), { width: widths[i] - pad * 2 }))) + pad * 2;
    };
    const drawRow = (cells, { font, fill, color }) => {
      const h = rowHeight(cells, font);
      const y = doc.y;
      if (fill) doc.rect(left, y, width, h).fill(fill);
      let x = left;
      cells.forEach((c, i) => {
        doc.font(font).fontSize(size).fillColor(color).text(clean(c), x + pad, y + pad, { width: widths[i] - pad * 2 });
        x += widths[i];
      });
      doc.moveTo(left, y + h).lineTo(left + width, y + h).lineWidth(0.5).strokeColor(LINE).stroke();
      doc.y = y + h;
    };
    const header = () => drawRow(columns.map((c) => c.label), { font: 'Helvetica-Bold', fill: TEAL_LIGHT, color: TEAL });

    ensure(rowHeight(columns.map((c) => c.label), 'Helvetica-Bold') + 24);
    header();
    rows.forEach((cells, n) => {
      if (doc.y + rowHeight(cells, 'Helvetica') > bottom()) {
        doc.addPage();
        header();
      }
      drawRow(cells, { font: 'Helvetica', fill: n % 2 ? STRIPE : null, color: INK });
    });
    doc.x = left;
    doc.moveDown(0.8);
  }

  // Label/value pairs as a two-column table without a header.
  function details(pairs) {
    const pad = 4;
    const lw = width * 0.32;
    for (const [label, value] of pairs) {
      doc.font('Helvetica').fontSize(10);
      const h = Math.max(
        doc.heightOfString(clean(label), { width: lw - pad }),
        doc.heightOfString(clean(value), { width: width - lw - pad })
      ) + pad * 2;
      ensure(h);
      const y = doc.y;
      doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(clean(label), left, y + pad, { width: lw - pad });
      doc.font('Helvetica-Bold').fillColor(INK).text(clean(value), left + lw, y + pad, { width: width - lw - pad });
      doc.moveTo(left, y + h).lineTo(left + width, y + h).lineWidth(0.5).strokeColor(LINE).stroke();
      doc.y = y + h;
    }
    doc.x = left;
    doc.moveDown(0.8);
  }

  // ---- Cover ----
  doc.rect(0, 0, doc.page.width, 150).fill(TEAL);
  doc.font('Helvetica-Bold').fontSize(13).fillColor('#ccfbf1').text('LeaseSync', left, 44, { width });
  doc.font('Helvetica-Bold').fontSize(28).fillColor('#ffffff').text('Your data', left, 64, { width });
  doc.font('Helvetica').fontSize(10).fillColor('#ccfbf1')
    .text(`Everything LeaseSync holds about you. Exported ${longDate(data.exportedAt)}.`, left, 104, { width });
  doc.y = 176;

  const a = data.account;
  heading('Your account', 15, TEAL);
  details([
    ['Name', a.name || '-'],
    ['Email', a.email],
    ['Postcode', a.postcode || 'Not given'],
    ['Account created', longDate(a.createdAt)],
    ['Reminder emails', [
      a.reminders.sevenDays && '7 days before',
      a.reminders.oneDay && '1 day before',
      a.reminders.rentDay && 'on rent day',
    ].filter(Boolean).join(', ') || 'Off'],
    ['Households', String(data.households.length)],
  ]);

  heading('About this file', 12);
  para('Documents are shown as LeaseSync stores them: personal details such as names, email addresses, phone numbers, bank details and addresses were replaced with labels like [TENANT_1] before anything was saved. Your password is never stored, only a one-way hash, so it is not in this file.', { size: 9.5, color: MUTED });
  para('A machine-readable copy of the same data is available as JSON from Settings.', { size: 9.5, color: MUTED });

  // ---- Households ----
  data.households.forEach((h, hi) => {
    doc.addPage();
    doc.font('Helvetica-Bold').fontSize(9).fillColor(MUTED).text(`HOUSEHOLD ${hi + 1} OF ${data.households.length}`, left, doc.y, { width });
    heading(h.name || 'Household', 20, TEAL, 4);
    note(`Your role: ${h.yourRole === 'OWNER' ? 'Owner' : 'Member'}. Joined ${longDate(h.joined)}.`);
    rule();

    heading('People', 12);
    table(
      [{ label: 'Name', width: 0.6 }, { label: 'Role', width: 0.4 }],
      h.members.map((m) => [m.name || '-', m.role === 'OWNER' ? 'Owner' : 'Member'])
    );

    if (!h.tenancies.length) note('No tenancies in this household.');

    for (const t of h.tenancies) {
      heading(`Tenancy: ${t.nickname}`, 15, TEAL);
      details([
        ['Postcode', t.postcode],
        ['Status', t.status === 'ENDED' ? `Ended${t.endedAt ? ` on ${longDate(t.endedAt)}` : ''}` : 'Active'],
        ['Started', longDate(t.startDate)],
        ['Rent', `${money(t.rentPence)} ${t.rentFrequency === 'WEEKLY' ? 'a week' : 'a month'}`],
        ['Rent due', t.rentFrequency === 'WEEKLY'
          ? ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][t.rentDueDay - 1] ?? '-'
          : `On the ${ordinal(t.rentDueDay)} of each month`],
        ['Deposit', t.depositPence == null ? 'Not added' : money(t.depositPence)],
        ['Deposit scheme', t.depositScheme || '-'],
        ['Last rent increase', t.lastRentIncrease ? longDate(t.lastRentIncrease) : '-'],
      ]);

      heading('Key dates', 12);
      if (t.keyDates.length) {
        table(
          [{ label: 'Date', width: 0.2 }, { label: 'Kind', width: 0.18 }, { label: 'What', width: 0.4 }, { label: 'Source', width: 0.22 }],
          t.keyDates.map((k) => [longDate(k.date), KEY_DATE_KINDS[k.kind] ?? k.kind, k.note ? `${k.title}\n${k.note}` : k.title, SOURCES_LABEL[k.source] ?? k.source])
        );
      } else note('No key dates.');

      heading('Checks', 12);
      if (t.flags.length) {
        table(
          [{ label: 'Check', width: 0.3 }, { label: 'Why', width: 0.42 }, { label: 'Quote', width: 0.28 }],
          t.flags.map((f) => [f.title, f.explanation, f.quote ? `"${f.quote}" (page ${f.page})` : '-'])
        );
      } else note('Nothing flagged.');

      heading('Documents', 12);
      if (!t.documents.length) note('No documents.');
      t.documents.forEach((d, di) => {
        heading(`${di + 1}. ${d.name}`, 11, INK, 2);
        note(`${d.kind === 'LETTER' ? 'Letter' : 'Agreement'} received ${longDate(d.receivedAt)}. ${d.pages.length} ${d.pages.length === 1 ? 'page' : 'pages'} of text kept.`
          + (d.textDeletedAt ? ` The page text was deleted on ${longDate(d.textDeletedAt)}, as LeaseSync's retention rules say.` : ''));
        if (d.terms.length) {
          table(
            [{ label: 'Term', width: 0.24 }, { label: 'Value', width: 0.22 }, { label: 'Status', width: 0.14 }, { label: 'Quote', width: 0.4 }],
            d.terms.map((x) => [
              TERM_BY_KEY[x.key]?.label ?? x.key,
              termValue(x.key, x.editedValue ?? x.value) + (x.editedValue != null ? ' (edited)' : ''),
              STATUS[x.status] ?? x.status,
              x.quote ? `"${x.quote}" (page ${x.page})` : '-',
            ])
          );
        }
        for (const p of d.pages) {
          ensure(60);
          doc.font('Helvetica-Bold').fontSize(9).fillColor(TEAL).text(`Page ${p.number}`, left, doc.y, { width });
          doc.moveDown(0.2);
          para(p.text, { size: 8.5, color: '#334155', gap: 0.8 });
        }
      });
    }
  });

  // ---- Footer on every page ----
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const saved = doc.page.margins.bottom;
    doc.page.margins.bottom = 0; // writing below the margin must not add a page
    const y = doc.page.height - 42;
    doc.moveTo(left, y - 8).lineTo(left + width, y - 8).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.font('Helvetica').fontSize(8).fillColor(MUTED)
      .text('LeaseSync gives general information, not legal advice. Get help from Shelter: england.shelter.org.uk', left, y, { width: width - 70, lineBreak: false });
    doc.text(`Page ${i - range.start + 1} of ${range.count}`, left + width - 70, y, { width: 70, align: 'right', lineBreak: false });
    doc.page.margins.bottom = saved;
  }

  doc.end();
  return done;
}
