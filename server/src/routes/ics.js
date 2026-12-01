import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { prisma } from '../db.js';
import { buildCalendar } from '../lib/ics.js';
import { rentRecurrenceRule, rentDueDates } from '../rules/rent.js';
import { hashFeedToken, rentTitle } from './calendar.js';

// Public calendar feed: GET /ics/<token>.ics
// Calendar apps can't log in, so the long random token in the URL is the key.
// We look it up by its SHA-256 hash; unknown or replaced tokens get 404.
export const icsRouter = Router();

icsRouter.use(
  rateLimit({
    windowMs: 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  })
);

const TOKEN_FILE = /^([A-Za-z0-9_-]{43})\.ics$/;
const isoDate = (d) => d.toISOString().slice(0, 10);

const KIND_LABEL = {
  RENT_INCREASE_EARLIEST: 'Earliest next rent increase',
  NOTICE_BY: 'Notice deadline',
  GAS_SAFETY: 'Gas safety check',
  INSPECTION: 'Inspection',
  OTHER: 'Key date',
};

icsRouter.get('/:file', async (req, res) => {
  const match = TOKEN_FILE.exec(req.params.file);
  if (!match) return res.status(404).type('text/plain').send('Not found');

  const tenancy = await prisma.tenancy.findUnique({
    where: { icsTokenHash: hashFeedToken(match[1]) },
    include: { keyDates: { orderBy: { date: 'asc' } } },
  });
  if (!tenancy) return res.status(404).type('text/plain').send('Not found');

  const startDate = isoDate(tenancy.startDate);
  const rentRule = { startDate, rentFrequency: tenancy.rentFrequency, rentDueDay: tenancy.rentDueDay };
  const firstRent = rentDueDates(rentRule, startDate, 1)[0];

  // Only the nickname and amounts: no names, emails or addresses in the feed.
  const events = [
    {
      uid: `rent-${tenancy.id}@leasesync`,
      date: firstRent,
      rrule: rentRecurrenceRule(rentRule),
      title: `${rentTitle(tenancy)} (${tenancy.nickname})`,
      description: 'From LeaseSync. This explains your agreement; it isn\'t legal advice.',
    },
    ...tenancy.keyDates.map((k) => ({
      uid: `${k.id}@leasesync`,
      date: isoDate(k.date),
      title: `${k.title} (${tenancy.nickname})`,
      description: `${KIND_LABEL[k.kind] ?? 'Key date'}. From LeaseSync.`,
    })),
  ];

  res
    .set({
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="leasesync.ics"',
      'Cache-Control': 'private, max-age=300',
      'X-Robots-Tag': 'noindex',
    })
    .send(buildCalendar({ name: `LeaseSync · ${tenancy.nickname}`, events }));
});
