import { defineConfig, devices } from '@playwright/test';

// Tests run against the real app: Express serving the built React app,
// connected to a separate test database that is wiped before each run.
const PORT = 3100;
export const BASE_URL = `http://localhost:${PORT}`;
export const TICK_SECRET = 'test-only-tick-secret-0123456789';

// Local default is the Docker Postgres from docker-compose.yml.
// CI sets TEST_DATABASE_URL to its own database.
process.env.TEST_DATABASE_URL ??=
  'postgresql://leasesync:leasesync@localhost:5433/leasesync_test';

export default defineConfig({
  testDir: './tests',
  testIgnore: 'live/**', // live-site smoke tests: playwright.live.config.js
  globalSetup: './tests/global-setup.js',
  fullyParallel: true,
  forbidOnly: !!process.env.CI, // a stray test.only fails CI
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['list']] : 'list',
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // Build the client, then start the server that serves it. The build gets
    // VITE_*_LOADER_MS=0 (below) so tests don't wait for the minimum loaders.
    command: 'npm run build && npm start',
    url: `${BASE_URL}/api/health`,
    env: {
      PORT: String(PORT),
      NODE_ENV: 'test',
      // Never call the real Gemini from tests: answers come from
      // tests/fixtures/ai/ (set here, so a developer's .env can't override it).
      AI_MODE: 'fake',
      GEMINI_API_KEY: '',
      VITE_PAGE_LOADER_MS: '0',
      VITE_SWITCH_LOADER_MS: '0',
      DATABASE_URL: process.env.TEST_DATABASE_URL,
      SESSION_SECRET: 'test-only-session-secret-not-used-anywhere-real',
      // Stage 9: forwarded letters and the tick. The inbox is never read in
      // tests (IMAP empty); emails arrive through POST /api/test/inbound.
      INBOX_ADDRESS: 'leasesync.in@gmail.com',
      IMAP_USER: '',
      IMAP_PASSWORD: '',
      CRON_SECRET: TICK_SECRET,
      // Stage 10: reminder emails are kept in memory (GET /api/test/outbox),
      // never sent.
      MAIL_MODE: 'console',
      APP_URL: BASE_URL,
    },
    // Always start a fresh server, so the in-memory rate limits start at zero.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
