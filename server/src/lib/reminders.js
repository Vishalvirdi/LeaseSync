// Stage 10: reminder emails, sent by the hourly tick.
//
// Each user chooses (Settings): 7 days before, 1 day before (both on by
// default) and, optionally, on rent day itself. "The dates" are the rent days
// and key dates of the ACTIVE tenancies in the user's households.
//
// No duplicates: a ReminderLog row (user, item, due date, send date) is
// written FIRST, and the unique key on it means a second tick, or two ticks
// at once, can't send the same reminder twice. If sending fails, the rows are
// deleted so the next tick tries again.
//
// One email per user per tick, listing everything due. Only the nickname,
// dates, amounts and titles go in it: never an address.
import { prisma } from '../db.js';
import { sendMail } from './mail.js';
import { addDays, longDate } from '../rules/dates.js';
import { rentDueDates, todayInUK } from '../rules/rent.js';
import { SOURCES } from '../rules/sources.js';

const DISCLAIMER =
  'LeaseSync gives general information, not legal advice. If you are unsure, '
  + `talk to Shelter: ${SOURCES.privateRenting.url}`;

const KIND_LABELS = {
  RENT_DUE: 'Rent',
  INSPECTION: 'Inspection',
  GAS_SAFETY: 'Gas safety check',
  NOTICE_BY: 'Notice deadline',
  RENT_INCREASE_EARLIEST: 'Earliest rent increase',
  OTHER: 'Key date',
};

const pounds = (pence) => `£${(pence / 100).toLocaleString('en-GB', { minimumFractionDigits: pence % 100 ? 2 : 0 })}`;
const iso = (d) => d.toISOString().slice(0, 10);
const appUrl = () => (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');

/** The reminders "when" for one user, as [daysBefore, rentOnly]. */
export function offsetsFor(user) {
  const out = [];
  if (user.remind7Days) out.push([7, false]);
  if (user.remind1Day) out.push([1, false]);
  if (user.remindRentDay) out.push([0, true]);
  return out;
}

const whenText = (daysBefore) =>
  daysBefore === 0 ? 'today' : daysBefore === 1 ? 'tomorrow' : `in ${daysBefore} days`;

/** The items due on `due` for one tenancy (rent and key dates). */
async function itemsDue(tenancy, due, rentOnly) {
  const items = [];
  const startDate = iso(tenancy.startDate);
  const [nextRent] = rentDueDates(
    { startDate, rentFrequency: tenancy.rentFrequency, rentDueDay: tenancy.rentDueDay },
    due,
    1
  );
  if (nextRent === due) {
    items.push({
      itemKey: `rent:${tenancy.id}`,
      kind: 'RENT_DUE',
      title: `Rent of ${pounds(tenancy.rentPence)} is due`,
      note: null,
      link: `${appUrl()}/calendar`,
    });
  }
  if (rentOnly) return items;
  const keyDates = await prisma.keyDate.findMany({
    where: { tenancyId: tenancy.id, date: new Date(`${due}T00:00:00Z`) },
    orderBy: { createdAt: 'asc' },
  });
  for (const k of keyDates) {
    items.push({
      itemKey: `key:${k.id}`,
      kind: k.kind,
      title: k.title,
      note: k.note,
      // The rule's source if it has one, else the clause checks page for
      // letter dates, else the calendar.
      link: k.sourceUrl || (k.source === 'LETTER' ? `${appUrl()}/clauses` : `${appUrl()}/calendar`),
    });
  }
  return items;
}

function buildEmail(name, entries) {
  const lines = [`Hi ${name || 'there'},`, '', 'Coming up in your tenancy:', ''];
  for (const e of entries) {
    lines.push(`- ${KIND_LABELS[e.kind] ?? 'Key date'}, ${whenText(e.daysBefore)} (${longDate(e.due)}), ${e.nickname}: ${e.title}`);
    if (e.note) lines.push(`  What it means: ${e.note}`);
    lines.push(`  More: ${e.link}`);
  }
  lines.push(
    '',
    `Change or turn off these reminders: ${appUrl()}/settings`,
    '',
    DISCLAIMER
  );
  const first = entries[0];
  const subject = entries.length === 1
    ? `Reminder: ${KIND_LABELS[first.kind] ?? 'Key date'} ${whenText(first.daysBefore)} (${first.nickname})`
    : `Reminder: ${entries.length} tenancy dates coming up`;
  return { subject, text: lines.join('\n') };
}

/**
 * Sends today's reminders. `today` and `onlyTenancyId` are for tests.
 * Returns counts only.
 */
export async function sendDueReminders({ today = todayInUK(), onlyTenancyId } = {}) {
  const report = { emails: 0, items: 0, failed: 0 };
  const users = await prisma.user.findMany({
    where: { OR: [{ remind7Days: true }, { remind1Day: true }, { remindRentDay: true }] },
    select: {
      id: true, name: true, email: true, remind7Days: true, remind1Day: true, remindRentDay: true,
      memberships: { select: { householdId: true } },
    },
  });

  for (const user of users) {
    const tenancies = await prisma.tenancy.findMany({
      where: {
        householdId: { in: user.memberships.map((m) => m.householdId) },
        status: 'ACTIVE',
        ...(onlyTenancyId ? { id: onlyTenancyId } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });
    if (!tenancies.length) continue;

    // Claim each reminder by writing its log row; a duplicate is skipped.
    const entries = [];
    const logIds = [];
    for (const [daysBefore, rentOnly] of offsetsFor(user)) {
      const due = addDays(today, daysBefore);
      for (const tenancy of tenancies) {
        if (iso(tenancy.startDate) > due) continue;
        for (const item of await itemsDue(tenancy, due, rentOnly)) {
          try {
            const log = await prisma.reminderLog.create({
              data: {
                userId: user.id,
                itemKey: item.itemKey,
                dueOn: new Date(`${due}T00:00:00Z`),
                remindOn: new Date(`${today}T00:00:00Z`),
              },
              select: { id: true },
            });
            logIds.push(log.id);
            entries.push({ ...item, due, daysBefore, nickname: tenancy.nickname });
          } catch (err) {
            if (err?.code !== 'P2002') throw err; // P2002: already sent
          }
        }
      }
    }
    if (!entries.length) continue;

    try {
      await sendMail({ to: user.email, ...buildEmail(user.name, entries) });
      report.emails += 1;
      report.items += entries.length;
    } catch (err) {
      console.error(`Reminders: send failed (${err?.name ?? 'Error'})`);
      await prisma.reminderLog.deleteMany({ where: { id: { in: logIds } } });
      report.failed += 1;
    }
  }
  return report;
}
