import { defineConfig, devices } from '@playwright/test';

// Tests run against the real app: Express serving the built React app.
const PORT = 3100;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI, // a stray test.only fails CI
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // Build the client, then start the server that serves it.
    command: 'npm run build && npm start',
    url: `http://localhost:${PORT}/api/health`,
    env: { PORT: String(PORT), NODE_ENV: 'test' },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
