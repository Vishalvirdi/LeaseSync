import { execSync } from 'node:child_process';
import path from 'node:path';

// Runs once before all tests so every run starts with an empty test database:
// 1. `prisma migrate deploy` creates any missing tables (it never drops data).
// 2. Then every table is emptied.
export default async function globalSetup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !new URL(url).pathname.endsWith('_test')) {
    // Safety net: never empty a database that isn't clearly a test one.
    throw new Error('Refusing to empty a database whose name does not end in _test');
  }

  execSync('npx prisma migrate deploy', {
    cwd: path.resolve(import.meta.dirname, '../server'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
  });

  // db.js reads DATABASE_URL when it is first imported, so set it first.
  process.env.DATABASE_URL = url;
  const { prisma } = await import('../server/src/db.js');
  const tables = await prisma.$queryRaw`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  if (list) await prisma.$executeRawUnsafe(`TRUNCATE ${list} CASCADE`);
  await prisma.$disconnect();
}
