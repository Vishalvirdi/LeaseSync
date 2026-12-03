import { prisma } from '../db.js';
import { householdLabel } from '../routes/household.js';

// Stage 12: everything LeaseSync holds that this user can see: their account,
// and every household they belong to with its tenancies, dates, documents
// (redacted page text), terms and flags. Never a password or token hash.
// Used by "Download my data" as JSON and as PDF (lib/exportPdf.js).

const day = (d) => (d ? d.toISOString().slice(0, 10) : null);

/** Returns the export object, or null if the user doesn't exist. */
export async function collectUserData(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      name: true, email: true, postcode: true, createdAt: true,
      remind7Days: true, remind1Day: true, remindRentDay: true,
      memberships: { select: { householdId: true, role: true, createdAt: true } },
    },
  });
  if (!user) return null;

  const households = [];
  for (const m of user.memberships) {
    const [members, tenancies] = await Promise.all([
      prisma.membership.findMany({
        where: { householdId: m.householdId },
        select: { role: true, user: { select: { name: true } } },
      }),
      prisma.tenancy.findMany({
        where: { householdId: m.householdId },
        orderBy: { createdAt: 'asc' },
        include: {
          keyDates: { orderBy: { date: 'asc' } },
          flags: true,
          documents: {
            orderBy: { receivedAt: 'asc' },
            include: { pages: { orderBy: { number: 'asc' } }, terms: true },
          },
        },
      }),
    ]);
    households.push({
      name: await householdLabel(m.householdId),
      yourRole: m.role,
      joined: m.createdAt,
      members: members.map((x) => ({ name: x.user.name, role: x.role })),
      tenancies: tenancies.map((t) => ({
        nickname: t.nickname,
        postcode: t.postcode,
        startDate: day(t.startDate),
        rentPence: t.rentPence,
        rentFrequency: t.rentFrequency,
        rentDueDay: t.rentDueDay,
        depositPence: t.depositPence,
        depositScheme: t.depositScheme,
        lastRentIncrease: day(t.lastRentIncrease),
        status: t.status,
        endedAt: t.endedAt,
        keyDates: t.keyDates.map((k) => ({ kind: k.kind, date: day(k.date), title: k.title, source: k.source, note: k.note })),
        flags: t.flags.map((f) => ({ kind: f.kind, title: f.title, explanation: f.explanation, quote: f.quote, page: f.page })),
        documents: t.documents.map((d) => ({
          kind: d.kind,
          name: d.name,
          receivedAt: d.receivedAt,
          textDeletedAt: d.textDeletedAt,
          pages: d.pages.map((p) => ({ number: p.number, text: p.text })),
          terms: d.terms.map((x) => ({
            key: x.key, value: x.value, editedValue: x.editedValue, quote: x.quote, page: x.page, status: x.status,
          })),
        })),
      })),
    });
  }

  return {
    exportedAt: new Date().toISOString(),
    account: {
      name: user.name, email: user.email, postcode: user.postcode, createdAt: user.createdAt,
      reminders: { sevenDays: user.remind7Days, oneDay: user.remind1Day, rentDay: user.remindRentDay },
    },
    households,
  };
}
