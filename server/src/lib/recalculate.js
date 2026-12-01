import { prisma } from '../db.js';
import { outdatedClauseFlags } from '../rules/clauses.js';
import { nextGasSafetyCheck } from '../rules/gasSafety.js';
import { earliestNextRentIncrease } from '../rules/rentIncrease.js';

const iso = (d) => d.toISOString().slice(0, 10);
const asDate = (s) => new Date(`${s}T00:00:00Z`);

/**
 * Works out a tenancy's rule results from scratch and replaces the old ones:
 * - KeyDate rows with source RULE (earliest next rent increase, next gas
 *   safety check), so they appear in the calendar, Home and the .ics feed;
 * - Flag rows for clauses that may no longer apply (from CONFIRMED terms).
 * Call after anything they depend on changes: tenancy details, terms, or
 * the user's own gas safety dates.
 */
export async function recalculateRules(tenancyId) {
  const tenancy = await prisma.tenancy.findUnique({
    where: { id: tenancyId },
    include: {
      keyDates: { where: { source: 'MANUAL', kind: 'GAS_SAFETY' }, orderBy: { date: 'desc' }, take: 1 },
      documents: {
        where: { kind: 'AGREEMENT' },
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
  const terms = tenancy.documents.flatMap((d) =>
    d.terms.map((t) => ({
      key: t.key,
      value: t.editedValue ?? t.value,
      quote: t.quote,
      page: t.page,
      documentId: d.id,
    }))
  );
  const flags = outdatedClauseFlags(terms);

  await prisma.$transaction([
    prisma.keyDate.deleteMany({ where: { tenancyId, source: 'RULE' } }),
    prisma.keyDate.createMany({
      data: ruleDates.map((r) => ({ ...r, tenancyId, source: 'RULE' })),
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
