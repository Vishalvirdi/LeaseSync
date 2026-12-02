import { prisma } from '../db.js';
import { outdatedClauseFlags } from '../rules/clauses.js';
import { nextGasSafetyCheck } from '../rules/gasSafety.js';
import { checkRentIncreaseLetter, earliestNextRentIncrease } from '../rules/rentIncrease.js';

const iso = (d) => d.toISOString().slice(0, 10);
const asDate = (s) => new Date(`${s}T00:00:00Z`);

/**
 * Works out a tenancy's rule results from scratch and replaces the old ones:
 * - KeyDate rows with source RULE (earliest next rent increase, next gas
 *   safety check), so they appear in the calendar, Home and the .ics feed;
 * - Flag rows for clauses that may no longer apply (from CONFIRMED terms);
 * - Stage 9, letters: KeyDate rows with source LETTER (new rent start, visit
 *   dates) and Flag rows when a confirmed rent increase notice may not follow
 *   the rules (checkRentIncreaseLetter).
 * Call after anything they depend on changes: tenancy details, terms, or
 * the user's own gas safety dates.
 */
export async function recalculateRules(tenancyId) {
  const tenancy = await prisma.tenancy.findUnique({
    where: { id: tenancyId },
    include: {
      keyDates: { where: { source: 'MANUAL', kind: 'GAS_SAFETY' }, orderBy: { date: 'desc' }, take: 1 },
      documents: {
        orderBy: { receivedAt: 'asc' },
        include: { terms: { where: { status: 'CONFIRMED' } } },
      },
    },
  });
  if (!tenancy) return;

  const ruleDates = [];

  // Earliest next rent increase: 12 months after the last one (or the start).
  const increase = earliestNextRentIncrease(
    iso(tenancy.lastRentIncrease ?? tenancy.startDate),
    { isStart: !tenancy.lastRentIncrease }
  );
  ruleDates.push({
    kind: 'RENT_INCREASE_EARLIEST',
    date: asDate(increase.date),
    title: 'Earliest next rent increase',
    note: increase.explanation,
    sourceUrl: increase.source.url,
  });

  // Next gas safety check: 12 months after the latest one the user added.
  const lastGas = tenancy.keyDates[0];
  if (lastGas) {
    const gas = nextGasSafetyCheck(iso(lastGas.date));
    ruleDates.push({
      kind: 'GAS_SAFETY',
      date: asDate(gas.date),
      title: 'Next gas safety check due',
      note: gas.explanation,
      sourceUrl: gas.source.url,
    });
  }

  // Clause flags from confirmed terms (the first agreement that has each).
  const terms = tenancy.documents.filter((d) => d.kind === 'AGREEMENT').flatMap((d) =>
    d.terms.map((t) => ({
      key: t.key,
      value: t.editedValue ?? t.value,
      quote: t.quote,
      page: t.page,
      documentId: d.id,
    }))
  );
  const flags = outdatedClauseFlags(terms);

  // Letters: their confirmed dates, and the rent increase check.
  const letterDates = [];
  const lastIncrease = iso(tenancy.lastRentIncrease ?? tenancy.startDate);
  for (const d of tenancy.documents.filter((doc) => doc.kind === 'LETTER')) {
    const t = Object.fromEntries(d.terms.map((term) => [term.key, { ...term, value: term.editedValue ?? term.value }]));
    const kind = t.letterKind?.value;
    const from = `From a letter: ${d.name}`;

    if (kind === 'RENT_INCREASE' && t.newRentFrom) {
      const amount = t.newRentPence ? ` (£${(t.newRentPence.value / 100).toLocaleString('en-GB')})` : '';
      letterDates.push({ kind: 'OTHER', date: asDate(t.newRentFrom.value), title: `New rent starts${amount}`, note: from });
    }
    if (t.visitDate) {
      const visit = {
        INSPECTION: ['INSPECTION', 'Inspection visit'],
        GAS_SAFETY: ['GAS_SAFETY', 'Gas safety check visit'],
        REPAIR: ['OTHER', 'Repair visit'],
      }[kind] ?? ['OTHER', 'Appointment from a letter'];
      letterDates.push({ kind: visit[0], date: asDate(t.visitDate.value), title: visit[1], note: from });
    }

    if (kind === 'RENT_INCREASE' && t.letterDate && t.newRentFrom) {
      const check = checkRentIncreaseLetter({
        letterDate: t.letterDate.value,
        newRentFrom: t.newRentFrom.value,
        lastIncrease,
      });
      for (const f of check.flags) {
        flags.push({
          kind: f.code,
          title: f.code === 'NOTICE_TOO_SHORT'
            ? "Rent increase notice: less than 2 months' notice"
            : 'Rent increase notice: less than 12 months since the last increase',
          explanation: `${f.message} ${check.explanation}`,
          quote: t.newRentFrom.quote,
          page: t.newRentFrom.page,
          documentId: d.id,
          source: check.source,
        });
      }
    }
  }

  await prisma.$transaction([
    prisma.keyDate.deleteMany({ where: { tenancyId, source: { in: ['RULE', 'LETTER'] } } }),
    prisma.keyDate.createMany({
      data: [
        ...ruleDates.map((r) => ({ ...r, tenancyId, source: 'RULE' })),
        ...letterDates.map((r) => ({ ...r, tenancyId, source: 'LETTER' })),
      ],
    }),
    prisma.flag.deleteMany({ where: { tenancyId } }),
    prisma.flag.createMany({
      data: flags.map((f) => ({
        tenancyId,
        kind: f.kind,
        title: f.title,
        explanation: f.explanation,
        quote: f.quote,
        page: f.page,
        documentId: f.documentId,
        sourceName: f.source.name,
        sourceUrl: f.source.url,
      })),
    }),
  ]);
}
