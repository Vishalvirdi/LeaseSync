import { test, expect } from '@playwright/test';
import { apiClient, registeredClient, newEmail, PASSWORD, FLAT } from './helpers.js';

test('UI: register, add a tenancy, refresh, still logged in', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email').fill(newEmail());
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page).toHaveURL(/\/tenancy$/);
  await page.getByLabel('Nickname').fill('Flat 2');
  await page.getByLabel('Postcode').fill('m1 1ae');
  await page.getByLabel('Start date').fill('2026-06-01');
  await page.getByLabel('Rent (£)').fill('1,150');
  await page.getByLabel('Due on (day of month)').fill('1');
  await page.getByRole('button', { name: 'Save tenancy' }).click();
  await expect(page.getByRole('status')).toHaveText('Saved');

  await page.reload();
  await expect(page).toHaveURL(/\/tenancy$/); // not bounced to /login
  await expect(page.getByLabel('Nickname')).toHaveValue('Flat 2');
  await expect(page.getByLabel('Postcode')).toHaveValue('M1 1AE');
  await expect(page.getByLabel('Rent (£)')).toHaveValue('1150.00');
});

test('UI: a deposit that is not a number is rejected, not saved as empty', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email').fill(newEmail());
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();

  await page.getByLabel('Nickname').fill('Flat 2');
  await page.getByLabel('Postcode').fill('M1 1AE');
  await page.getByLabel('Start date').fill('2026-06-01');
  await page.getByLabel('Rent (£)').fill('1150');
  await page.getByLabel('Deposit (£, optional)').fill('about a grand');
  await page.getByRole('button', { name: 'Save tenancy' }).click();

  await expect(page.getByText('Enter an amount, e.g. 1326.00')).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0); // nothing was saved
});

test('UI: a lost reply to "create" does not make a duplicate tenancy', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email').fill(newEmail());
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();

  await page.getByLabel('Nickname').fill('Flat 2');
  await page.getByLabel('Postcode').fill('M1 1AE');
  await page.getByLabel('Start date').fill('2026-06-01');
  await page.getByLabel('Rent (£)').fill('1150');

  // The first create reaches the server, but the browser never gets the reply.
  await page.route('**/api/tenancies', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    await route.fetch();
    await route.abort('connectionreset');
  }, { times: 1 });

  await page.getByRole('button', { name: 'Save tenancy' }).click();
  await expect(page.getByRole('status')).toHaveText(/Couldn't confirm/);

  await page.getByRole('button', { name: 'Save tenancy' }).click();
  await expect(page.getByRole('status')).toHaveText('Saved');

  const { tenancies } = await (await page.request.get('/api/tenancies')).json();
  expect(tenancies).toHaveLength(1);
});

test('API: a huge email on login is rejected without a crash', async () => {
  const api = await apiClient();
  const res = await api.post('/api/auth/login', {
    data: { email: `${'a'.repeat(90_000)}@example.test`, password: PASSWORD },
  });
  expect(res.status()).toBe(400);
});

test('API: registering the same email twice gets 409', async () => {
  const { email } = await registeredClient();
  const api = await apiClient();
  const res = await api.post('/api/auth/register', { data: { email, password: PASSWORD } });
  expect(res.status()).toBe(409);
});

test('API: logged out gets 401', async () => {
  const api = await apiClient();
  expect((await api.get('/api/tenancies')).status()).toBe(401);
  expect((await api.get('/api/auth/me')).status()).toBe(401);
  expect((await api.post('/api/tenancies', { data: FLAT })).status()).toBe(401);
});

test("API: another household's tenancy gets 404", async () => {
  const alice = await registeredClient();
  const bob = await registeredClient();

  const created = await alice.api.post('/api/tenancies', { data: FLAT });
  expect(created.status()).toBe(201);
  const { tenancy } = await created.json();

  expect((await bob.api.get(`/api/tenancies/${tenancy.id}`)).status()).toBe(404);
  expect((await bob.api.put(`/api/tenancies/${tenancy.id}`, { data: FLAT })).status()).toBe(404);
  expect((await (await bob.api.get('/api/tenancies')).json()).tenancies).toEqual([]);

  // Alice still sees her own.
  expect((await alice.api.get(`/api/tenancies/${tenancy.id}`)).status()).toBe(200);
});

test('API: the sixth wrong password gets 429', async () => {
  const { email } = await registeredClient();
  const api = await apiClient();
  const wrong = { email, password: 'wrong-password-123' };

  for (let i = 1; i <= 5; i++) {
    expect((await api.post('/api/auth/login', { data: wrong })).status()).toBe(401);
  }
  expect((await api.post('/api/auth/login', { data: wrong })).status()).toBe(429);
});

test('API: login and logout', async () => {
  const { email } = await registeredClient();
  const api = await apiClient();

  expect((await api.post('/api/auth/login', { data: { email, password: PASSWORD } })).status()).toBe(200);
  expect((await api.get('/api/auth/me')).status()).toBe(200);
  expect((await api.post('/api/auth/logout', { data: {} })).status()).toBe(204);
  expect((await api.get('/api/auth/me')).status()).toBe(401);
});

test('API: bad input is rejected', async () => {
  const { api } = await registeredClient();

  // Password too short.
  const short = await api.post('/api/auth/register', {
    data: { email: newEmail(), password: 'short' },
  });
  expect(short.status()).toBe(400);

  // Trying to pick the household yourself is refused.
  const sneaky = await api.post('/api/tenancies', {
    data: { ...FLAT, householdId: 'someone-elses' },
  });
  expect(sneaky.status()).toBe(400);

  // Weekly rent due on day 9 makes no sense.
  const weekly = await api.post('/api/tenancies', {
    data: { ...FLAT, rentFrequency: 'WEEKLY', rentDueDay: 9 },
  });
  expect(weekly.status()).toBe(400);
  expect((await weekly.json()).fields.rentDueDay).toBeTruthy();
});

test('API: change requests from another site are blocked', async ({ playwright }) => {
  const evil = await playwright.request.newContext({
    baseURL: 'http://localhost:3100',
    extraHTTPHeaders: { origin: 'https://evil.example' },
  });
  const res = await evil.post('/api/auth/register', {
    data: { email: newEmail(), password: PASSWORD },
  });
  expect(res.status()).toBe(403);
});
