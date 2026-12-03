import { test, expect } from '@playwright/test';
import { apiClient, registeredClient, newEmail, PASSWORD, FLAT } from './helpers.js';

test('UI: register, add a tenancy, refresh, still logged in', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email').fill(newEmail());
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();

  // New accounts land on Home, which offers to add a tenancy.
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();
  await page.getByRole('link', { name: 'Add your tenancy', exact: true }).click();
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
  // Saved tenancies show as tiles.
  const tile = page.getByRole('article', { name: 'Flat 2' });
  await expect(tile).toContainText('M1 1AE');
  await expect(tile).toContainText('£1,150');
  await expect(tile).toContainText('On the 1st of each month');
});

test('UI: a deposit that is not a number is rejected, not saved as empty', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email').fill(newEmail());
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('link', { name: 'Add your tenancy', exact: true }).click();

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
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('link', { name: 'Add your tenancy', exact: true }).click();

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

test('UI: sign up needs the not-legal-advice box ticked; log in page works', async ({ page }) => {
  await page.goto('/register');
  await expect(page.getByRole('link', { name: /Shelter/ })).toBeVisible();
  await page.getByLabel('Email address').fill(newEmail());
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/register$/); // browser blocks submit: box not ticked

  // Show/hide password toggle.
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text');

  await page.getByRole('link', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

test('API: registering the same email twice gets 409', async () => {
  const { email } = await registeredClient();
  const api = await apiClient();
  const res = await api.post('/api/auth/register', {
    data: { name: 'Sam Taylor', email, password: PASSWORD },
  });
  expect(res.status()).toBe(409);
});

test('API: sign-up passwords must mix lower, upper, number and special', async () => {
  const api = await apiClient();
  for (const weak of ['alllowercase1!', 'ALLUPPERCASE1!', 'NoNumbersHere!', 'NoSpecial1234']) {
    const res = await api.post('/api/auth/register', {
      data: { name: 'Sam Taylor', email: newEmail(), password: weak },
    });
    expect(res.status(), weak).toBe(400);
    expect((await res.json()).fields.password, weak).toBeTruthy();
  }
});

test('API: optional postcode is checked and stored in standard form', async () => {
  const api = await apiClient();
  const bad = await api.post('/api/auth/register', {
    data: { name: 'Sam Taylor', email: newEmail(), password: PASSWORD, postcode: '12345' },
  });
  expect(bad.status()).toBe(400);
  expect((await bad.json()).fields.postcode).toBeTruthy();

  const good = await api.post('/api/auth/register', {
    data: { name: 'Sam Taylor', email: newEmail(), password: PASSWORD, postcode: 'sw1a1aa' },
  });
  expect(good.status()).toBe(201);
  expect((await good.json()).user.postcode).toBe('SW1A 1AA');

  // Blank means "not given".
  const blank = await (await apiClient()).post('/api/auth/register', {
    data: { name: 'Sam Taylor', email: newEmail(), password: PASSWORD, postcode: '  ' },
  });
  expect(blank.status()).toBe(201);
  expect((await blank.json()).user.postcode).toBeNull();
});

test('UI: the password checklist ticks off each rule', async ({ page }) => {
  await page.goto('/register');
  const hints = page.locator('ul li');
  await page.getByLabel('Password', { exact: true }).fill('abc');
  await expect(hints.filter({ hasText: 'A lowercase letter' })).toContainText('(done)');
  await expect(hints.filter({ hasText: 'A capital letter' })).toContainText('(needed)');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await expect(page.getByText('(needed)')).toHaveCount(0);
});

test('API: sign-up needs a name, and the name comes back from /me', async () => {
  const api = await apiClient();
  const noName = await api.post('/api/auth/register', {
    data: { name: '   ', email: newEmail(), password: PASSWORD },
  });
  expect(noName.status()).toBe(400);
  expect((await noName.json()).fields.name).toBeTruthy();

  const { api: signedUp } = await registeredClient();
  const me = await (await signedUp.get('/api/auth/me')).json();
  expect(me.user.name).toBe('Sam Taylor');
});

test('UI: Home shows the next rent payment for the tenancy', async ({ page }) => {
  // Sign up in the browser, then add a tenancy through the same session.
  await page.goto('/register');
  await page.getByLabel('Email address').fill(newEmail());
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();

  const res = await page.request.post('/api/tenancies', {
    data: FLAT,
    headers: { origin: new URL(page.url()).origin },
  });
  expect(res.status()).toBe(201);

  await page.reload();
  await expect(page.getByText('Upcoming payment')).toBeVisible();
  await expect(page.getByText('£1,150').first()).toBeVisible();
  await expect(page.getByText(/Due (today|tomorrow|in \d+ days)/).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Shelter', exact: true })).toBeVisible();
});

test('API: dashboard needs login and only shows your own tenancy', async () => {
  expect((await (await apiClient()).get('/api/dashboard')).status()).toBe(401);

  const alice = await registeredClient();
  const bob = await registeredClient();
  await alice.api.post('/api/tenancies', { data: FLAT });

  const a = await (await alice.api.get('/api/dashboard')).json();
  expect(a.name).toBe('Sam Taylor');
  expect(a.tenancy.nickname).toBe('Flat 2');
  // The next 3 rent days, plus key dates the rules worked out (Stage 7).
  expect(a.upcoming.filter((u) => u.kind === 'RENT_DUE')).toHaveLength(3);
  expect(a.upcoming.map((u) => u.kind)).toContain('RENT_INCREASE_EARLIEST');
  expect(a.upcoming[0]).toMatchObject({ kind: 'RENT_DUE', amountPence: 115000 });
  expect(a.flagsCount).toBe(0);

  const b = await (await bob.api.get('/api/dashboard')).json();
  expect(b.tenancy).toBeNull();
  expect(b.upcoming).toEqual([]);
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
    data: { name: 'Sam Taylor', email: newEmail(), password: 'short' },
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

test('UI: signing up or logging in shows a loader until Home opens', async ({ page }) => {
  // Slow the server down on purpose, like the free plan waking up.
  const slow = async (route) => {
    await new Promise((r) => setTimeout(r, 1000));
    await route.continue();
  };
  await page.route('**/api/auth/register', slow);
  await page.route('**/api/auth/login', slow);

  const email = newEmail();
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Creating your account').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Creating your account/ })).toBeDisabled();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();

  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByRole('button', { name: 'Yes, log out' }).click();
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('Logging you in')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();
});

test('UI: "Log out" asks first; Cancel keeps you logged in', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Email address').fill(newEmail());
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();

  await page.getByRole('button', { name: 'Log out' }).click();
  const dialog = page.getByRole('dialog', { name: 'Log out of LeaseSync?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();
  expect((await page.request.get('/api/auth/me')).status()).toBe(200);

  await page.getByRole('button', { name: 'Log out' }).click();
  await dialog.getByRole('button', { name: 'Yes, log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get('/api/auth/me')).status()).toBe(401);
});
