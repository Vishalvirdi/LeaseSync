import { defineConfig, env } from 'prisma/config';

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
    url: env('DATABASE_URL'),
  },
});
