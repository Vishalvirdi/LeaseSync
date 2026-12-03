// Live-site smoke tests (playwright.live.config.js). One made-up account per
// run; no AI calls; the account is deleted at the end (Stage 12), so runs
// leave nothing behind.
import { test, expect } from '@playwright/test';
import { LIVE_URL } from '../../playwright.live.config.js';

const PASSWORD = 'Correct-Horse-42!';
const email = `live-smoke-${Date.now()}@example.test`;

test.describe.configure({ mode: 'serial' });

test('the site is up: health, HTTPS and security headers', async ({ request }) => {
  const res = await request.get('/api/health', { timeout: 100_000 }); // may be waking up
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
  const home = await request.get('/');
  expect(home.status()).toBe(200);
  expect(home.headers()['strict-transport-security']).toContain('max-age');
  expect(home.headers()['content-security-policy']).toContain("default-src 'self'");
  expect(home.headers()['x-content-type-options']).toBe('nosniff');
});

test('the API refuses other sites, non-JSON and logged-out users', async ({ request }) => {
  const bad = await request.post('/api/auth/login', { headers: { origin: 'https://evil.example' }, data: {} });
  expect(bad.status()).toBe(403);
  const form = await request.post('/api/auth/login', {
    headers: { origin: LIVE_URL, 'content-type': 'application/x-www-form-urlencoded' },
    data: 'email=a&password=b',
  });
  expect(form.status()).toBe(415);
  expect((await request.get('/api/auth/me')).status()).toBe(401);
  expect((await request.get('/api/tenancies')).status()).toBe(401);
  expect((await request.get('/ics/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.ics')).status()).toBe(404);
});

test('the privacy page is public', async ({ page }) => {
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: 'Privacy', level: 1 })).toBeVisible();
  await expect(page.getByText(/made-up agreements only/i)).toBeVisible();
});

test('logged out, the app sends you to log in', async ({ page }) => {
  await page.goto('/calendar');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
});

test('sign up, add a tenancy, visit every page, delete it, log out and back in', async ({ page }) => {
  // Sign up (a weak password is refused first).
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Live Smoke');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('weakpass');
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/register$/);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: /Live/ })).toBeVisible();

  // A tenancy (made up), through the API like the browser would.
  const created = await page.request.post('/api/tenancies', {
    headers: { origin: LIVE_URL },
    data: {
      nickname: 'Smoke Flat', postcode: 'SW1A 1AA', startDate: '2026-06-01', rentPence: 115000,
      rentFrequency: 'MONTHLY', rentDueDay: 1, depositPence: 132600, depositScheme: 'DPS',
    },
  });
  expect(created.status()).toBe(201);
  const { tenancy } = await created.json();

  // Every page loads for it.
  await page.goto('/');
  await expect(page.getByText('£1,150', { exact: true }).first()).toBeVisible();
  for (const [link, heading] of [
    ['Calendar', 'Tenancy calendar'],
    ['Documents', 'Your tenancy documents'],
    ['Review', 'Review extracted terms'],
    ['Clause checks', /Clause checks/],
    ['Settings', 'Settings'],
    ['My tenancies', 'My tenancies'],
  ]) {
    await page.getByRole('link', { name: link, exact: true }).first().click();
    await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
  }
  await expect(page.getByRole('article', { name: 'Smoke Flat' })).toBeVisible();

  // The calendar API and the date rules answer.
  const cal = await page.request.get(`/api/tenancies/${tenancy.id}/calendar?from=2026-12-01&to=2026-12-31`);
  expect(cal.status()).toBe(200);
  expect(JSON.stringify(await cal.json())).toContain('2026-12-01');
  const moveOut = await page.request.get(`/api/tenancies/${tenancy.id}/move-out?leaveOn=2027-03-31`);
  expect((await moveOut.json()).noticeBy).toBe('2027-01-31');

  // Settings: reminder defaults, and an invite link (Stages 10 and 11).
  const settings = await (await page.request.get('/api/settings')).json();
  expect(settings.reminders).toEqual({ sevenDays: true, oneDay: true, rentDay: false });
  const invite = await page.request.post('/api/household/invites', { headers: { origin: LIVE_URL }, data: {} });
  expect(invite.status()).toBe(201);
  expect((await invite.json()).url).toMatch(/^https:\/\/leasesync\.onrender\.com\/join\/[A-Za-z0-9_-]{43}$/);
  const exported = await page.request.get('/api/account/export');
  expect(exported.status()).toBe(200);
  expect(JSON.stringify(await exported.json())).toContain('Smoke Flat');

  // Log out, then log back in.
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByRole('button', { name: 'Yes, log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: /Live/ })).toBeVisible();

  // Clean up (Stage 12): delete the account from Settings; then it can't log in.
  await page.getByRole('link', { name: 'Settings' }).first().click();
  const privacy = page.getByRole('region', { name: 'Privacy' });
  await privacy.getByRole('button', { name: 'Delete account' }).click();
  await privacy.getByLabel('Your password, to confirm').fill(PASSWORD);
  await privacy.getByRole('button', { name: 'Delete everything' }).click();
  await expect(page).toHaveURL(/\/login$/);
  const gone = await page.request.post('/api/auth/login', { headers: { origin: LIVE_URL }, data: { email, password: PASSWORD } });
  expect(gone.status()).toBe(401);
  expect((await page.request.get(`/api/tenancies/${tenancy.id}`)).status()).toBe(401);
});
