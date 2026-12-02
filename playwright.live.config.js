import { defineConfig, devices } from '@playwright/test';

// Smoke tests against the LIVE site (not part of `npm test` or CI).
// Run: npm run test:live   (or LIVE_URL=https://... npm run test:live)
// They create ONE made-up account per run, never use the AI, and delete the
// tenancy they add. No database reset, no local server.
export const LIVE_URL = process.env.LIVE_URL || 'https://leasesync.onrender.com';

export default defineConfig({
  testDir: './tests/live',
  fullyParallel: false,
  workers: 1, // gentle on the free plan and the sign-up limit
  retries: 0,
  timeout: 180_000, // the free plan can take a minute to wake up
  expect: { timeout: 30_000 }, // live pages are slower than local ones
  reporter: 'list',
  use: { baseURL: LIVE_URL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
