// Stage 4: key dates, the calendar and the private .ics feed.
import { test, expect } from '@playwright/test';
import { apiClient, registeredClient, newEmail, PASSWORD, FLAT } from './helpers.js';

// A logged-in API client with one tenancy.
async function withTenancy(overrides = {}) {
  const { api, email } = await registeredClient();
  const res = await api.post('/api/tenancies', { data: { ...FLAT, ...overrides } });
  expect(res.status()).toBe(201);
  return { api, email, tenancy: (await res.json()).tenancy };
}

test('API: calendar shows rent (calculated) and key dates (stored) for a range', async () => {
  const { api, tenancy } = await withTenancy();
  const add = await api.post(`/api/tenancies/${tenancy.id}/key-dates`, {
    data: { kind: 'GAS_SAFETY', date: '2026-12-14', title: 'Gas safety check' },
  });
  expect(add.status()).toBe(201);

  const res = await api.get(`/api/tenancies/${tenancy.id}/calendar?from=2026-11-30&to=2027-01-10`);
  expect(res.status()).toBe(200);
  const { events, hasFeedLink } = await res.json();
  expect(hasFeedLink).toBe(false);
  expect(events.map((e) => [e.date, e.kind])).toEqual([
    ['2026-12-01', 'RENT_DUE'],
    ['2026-12-14', 'GAS_SAFETY'],
    ['2027-01-01', 'RENT_DUE'],
  ]);
  expect(events[0]).toMatchObject({ source: 'RULE', amountPence: 115000 });
  expect(events[1]).toMatchObject({ source: 'MANUAL', title: 'Gas safety check' });
});

test('API: key dates are checked, and rent cannot be typed in by hand', async () => {
  const { api, tenancy } = await withTenancy();
  const url = `/api/tenancies/${tenancy.id}/key-dates`;
  expect((await api.post(url, { data: { kind: 'RENT_DUE', date: '2026-12-01', title: 'x' } })).status()).toBe(400);
  expect((await api.post(url, { data: { kind: 'OTHER', date: '01/12/2026', title: 'x' } })).status()).toBe(400);
  expect((await api.post(url, { data: { kind: 'OTHER', date: '2026-12-01', title: '   ' } })).status()).toBe(400);
  expect((await api.post(url, { data: { kind: 'OTHER', date: '2026-12-01', title: 'x', tenancyId: 'y' } })).status()).toBe(400);

  const range = `/api/tenancies/${tenancy.id}/calendar`;
  expect((await api.get(`${range}?from=2027-01-10&to=2026-12-01`)).status()).toBe(400); // backwards
  expect((await api.get(`${range}?from=2026-01-01&to=2026-12-31`)).status()).toBe(400); // too long
});

test("API: another household can't see, add to or delete from your calendar", async () => {
  const alice = await withTenancy();
  const bob = await registeredClient();
  const base = `/api/tenancies/${alice.tenancy.id}`;

  const kd = await (await alice.api.post(`${base}/key-dates`, {
    data: { kind: 'INSPECTION', date: '2026-12-08', title: 'Inspection' },
  })).json();

  expect((await bob.api.get(`${base}/calendar?from=2026-12-01&to=2026-12-31`)).status()).toBe(404);
  expect((await bob.api.post(`${base}/key-dates`, { data: { kind: 'OTHER', date: '2026-12-02', title: 'x' } })).status()).toBe(404);
  expect((await bob.api.delete(`${base}/key-dates/${kd.keyDate.id}`, { data: {} })).status()).toBe(404);
  expect((await bob.api.post(`${base}/feed-link`, { data: {} })).status()).toBe(404);

  // Alice can delete her own.
  expect((await alice.api.delete(`${base}/key-dates/${kd.keyDate.id}`, { data: {} })).status()).toBe(204);
  expect((await alice.api.delete(`${base}/key-dates/${kd.keyDate.id}`, { data: {} })).status()).toBe(404);
});

test('API: the .ics feed has the repeating rent event, and an old link returns 404', async () => {
  const { api, email, tenancy } = await withTenancy({ rentDueDay: 31 });
  await api.post(`/api/tenancies/${tenancy.id}/key-dates`, {
    data: { kind: 'INSPECTION', date: '2026-12-08', title: 'Agent visit, 10am' },
  });

  const first = await (await api.post(`/api/tenancies/${tenancy.id}/feed-link`, { data: {} })).json();
  const path = new URL(first.url).pathname;
  expect(path).toMatch(/^\/ics\/[A-Za-z0-9_-]{43}\.ics$/);

  const feed = await (await apiClient()).get(path); // no login: calendar apps can't log in
  expect(feed.status()).toBe(200);
  expect(feed.headers()['content-type']).toContain('text/calendar');
  const ics = await feed.text();
  expect(ics).toContain('BEGIN:VCALENDAR');
  expect(ics).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
  expect(ics).toContain('DTSTART;VALUE=DATE:20260630'); // first rent on/after 1 Jun start: 30 Jun
  expect(ics).toContain('SUMMARY:Agent visit\\, 10am (Flat 2)');
  // Privacy: no email or name in the feed.
  expect(ics).not.toContain(email);
  expect(ics).not.toContain('Sam Taylor');

  // A new link replaces the old one.
  const second = await (await api.post(`/api/tenancies/${tenancy.id}/feed-link`, { data: {} })).json();
  expect(second.url).not.toBe(first.url);
  expect((await (await apiClient()).get(path)).status()).toBe(404);
  expect((await (await apiClient()).get(new URL(second.url).pathname)).status()).toBe(200);

  // Made-up and malformed tokens.
  expect((await (await apiClient()).get(`/ics/${'a'.repeat(43)}.ics`)).status()).toBe(404);
  expect((await (await apiClient()).get('/ics/not-a-token.ics')).status()).toBe(404);

  // Only a hash is stored: the API never returns the token again.
  const cal = await (await api.get(`/api/tenancies/${tenancy.id}/calendar?from=2026-12-01&to=2026-12-31`)).json();
  expect(cal.hasFeedLink).toBe(true);
  expect(JSON.stringify(cal)).not.toContain(new URL(second.url).pathname.slice(5, 48));
});

test('UI: add a key date and see it in the calendar', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email address').fill(newEmail());
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();

  const origin = new URL(page.url()).origin;
  expect((await page.request.post('/api/tenancies', { data: FLAT, headers: { origin } })).status()).toBe(201);

  await page.getByRole('link', { name: 'Calendar' }).first().click();
  await expect(page.getByRole('heading', { name: 'Tenancy calendar' })).toBeVisible();

  // Add a date in the month currently shown (the 20th avoids month-edge cases).
  const today = await page.evaluate(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date()));
  const date = `${today.slice(0, 8)}20`;
  await page.getByRole('combobox', { name: 'Type' }).selectOption('INSPECTION');
  await page.getByLabel('Date', { exact: true }).fill(date);
  await page.getByLabel('Title', { exact: true }).fill('Agent inspection');
  await page.getByRole('button', { name: 'Add date' }).click();
  await expect(page.getByRole('status')).toHaveText('Added');

  const cell = page.locator(`[data-date="${date}"]`);
  await expect(cell.getByText('Agent inspection')).toBeVisible();
  // Rent on the 1st shows in the same month's grid.
  await expect(page.locator(`[data-date="${today.slice(0, 8)}01"]`).getByText(/Rent due/)).toBeVisible();

  // Filters: "Rent" hides the inspection.
  await page.getByRole('button', { name: 'Rent', exact: true }).click();
  await expect(cell.getByText('Agent inspection')).toHaveCount(0);
  await page.getByRole('button', { name: 'All dates' }).click();

  // List view can delete it.
  await page.getByRole('button', { name: 'list' }).click();
  await page.getByRole('button', { name: 'Delete Agent inspection' }).click();
  await expect(page.getByText('Agent inspection')).toHaveCount(0);
});

test('UI: create a private calendar link', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email address').fill(newEmail());
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();
  const origin = new URL(page.url()).origin;
  await page.request.post('/api/tenancies', { data: FLAT, headers: { origin } });

  await page.goto('/calendar');
  await page.getByRole('button', { name: 'Create my private link' }).click();
  const url = await page.getByTestId('feed-url').textContent();
  expect(url).toMatch(/\/ics\/[A-Za-z0-9_-]{43}\.ics$/);
  const feed = await page.request.get(url);
  expect(feed.status()).toBe(200);
});

test('UI: adding a key date shows "Adding…", updates the calendar, and jumps to its month', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email address').fill(newEmail());
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();
  const origin = new URL(page.url()).origin;
  await page.request.post('/api/tenancies', { data: FLAT, headers: { origin } });
  await page.getByRole('link', { name: 'Calendar' }).first().click();
  await expect(page.getByRole('heading', { name: 'Tenancy calendar' })).toBeVisible();

  // Slow the save and the reload down on purpose, like the free plan.
  const slow = async (route) => {
    await new Promise((r) => setTimeout(r, 700));
    await route.continue();
  };
  await page.route('**/key-dates', slow);
  await page.route('**/calendar?*', slow);

  // A date three months ahead: the calendar should move there.
  const today = await page.evaluate(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date()));
  const d = new Date(`${today.slice(0, 8)}15T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 3);
  const date = d.toISOString().slice(0, 10);

  await page.getByRole('combobox', { name: 'Type' }).selectOption('INSPECTION');
  await page.getByLabel('Date', { exact: true }).fill(date);
  await page.getByLabel('Title', { exact: true }).fill('Agent inspection');
  await page.getByRole('button', { name: 'Add date' }).click();
  await expect(page.getByRole('button', { name: 'Adding…' })).toBeDisabled();
  await expect(page.getByTestId('calendar-updating')).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Added');
  await expect(page.getByTestId('calendar-updating')).toHaveCount(0);
  await expect(page.locator(`[data-date="${date}"]`).getByText('Agent inspection')).toBeVisible();
});
