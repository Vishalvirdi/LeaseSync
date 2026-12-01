import { defineConfig } from 'prisma/config';

// Load server/.env for local commands. Values already set (CI, tests) win.
try {
  process.loadEnvFile();
} catch {
  // No .env file (CI, Docker): that's fine.
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'node prisma/seed.js',
  },
  datasource: {
    // Prisma CLI commands (migrate, generate) use this URL. On Neon, DIRECT_URL
    // is the direct connection (migrations can't run through the pooler);
    // the running app uses the pooled DATABASE_URL (see src/db.js).
    // Locally and in CI there is no pooler, so DATABASE_URL is used.
    url: process.env.DIRECT_URL || process.env.DATABASE_URL,
  },
});
