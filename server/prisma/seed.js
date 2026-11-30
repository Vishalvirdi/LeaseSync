// Adds one made-up demo account and tenancy to the local database.
// Run with: npm run db:seed --workspace server   (safe to run again)
import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { prisma } from '../src/db.js';

const email = 'demo@leasesync.test';
// No password in code or logs. Set SEED_PASSWORD in server/.env to choose
// one you can log in with; otherwise a random, unknown one is used.
const password = process.env.SEED_PASSWORD || randomBytes(24).toString('base64url');

const passwordHash = await argon2.hash(password);
const user = await prisma.user.upsert({
  where: { email },
  update: { passwordHash },
  create: {
    email,
    passwordHash,
    memberships: {
      create: { role: 'OWNER', household: { create: { name: 'Demo household' } } },
    },
  },
  include: { memberships: true },
});

const householdId = user.memberships[0].householdId;

// Start clean so re-running doesn't make duplicates.
await prisma.tenancy.deleteMany({ where: { householdId } });
await prisma.tenancy.create({
  data: {
    householdId,
    nickname: 'Flat 2',
    postcode: 'M1 1AE',
    startDate: new Date('2026-06-01T00:00:00Z'),
    rentPence: 115000, // £1,150
    rentFrequency: 'MONTHLY',
    rentDueDay: 1,
    depositPence: 132600,
    depositScheme: 'Deposit Protection Service',
  },
});

console.log(
  process.env.SEED_PASSWORD
    ? `Seeded "Flat 2" for ${email} (password from SEED_PASSWORD).`
    : `Seeded "Flat 2" for ${email}. Set SEED_PASSWORD in server/.env to log in as this user.`
);
await prisma.$disconnect();
