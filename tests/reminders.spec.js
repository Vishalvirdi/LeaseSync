// Stage 10: reminder emails, sent by the hourly tick. MAIL_MODE=console in
// tests, so "sent" emails are kept in memory and read through
// GET /api/test/outbox. The tick gets a fixed `today` (tests only) and
// `onlyTenancyId`, so it never depends on the real date or other tests.
import { test, expect, request } from '@playwright/test';
import { registeredClient, newEmail, PASSWORD, FLAT } from './helpers.js';
import { BASE_URL, TICK_SECRET } from '../playwright.config.js';

// FLAT: £1,150 a month, due on the 1st, from 1 June 2026.
async function setup() {
  const { api, email } = await registeredClient(); // account name: Sam Taylor
  const { tenancy } = await (await api.post('/api/tenancies', { data: FLAT })).json();
  return { api, email, tenancy };
}

async function tick(tenancyId, today) {
  const machine = await request.newContext({ baseURL: BASE_URL });
  const res = await machine.post('/api/cron/tick', {
    data: { onlyTenancyId: tenancyId, today },
    headers: { 'x-tick-secret': TICK_SECRET },
  });
  expect(res.status()).toBe(200);
  return (await res.json()).reminders;
}

const outbox = async (api) => (await (await api.get('/api/test/outbox')).json()).emails;
const save = (api, reminders) => api.put('/api/settings/reminders', { data: reminders });

test('API: reminders default to 7 days and 1 day before; settings are checked', async () => {
  const { api, email } = await setup();
  const settings = await (await api.get('/api/settings')).json();
  expect(settings).toEqual({ email, reminders: { sevenDays: true, oneDay: true, rentDay: false }, mailOn: false });

  expect((await save(api, { sevenDays: 'yes', oneDay: true, rentDay: false })).status()).toBe(400);
  expect((await save(api, { sevenDays: true, oneDay: true })).status()).toBe(400);
  expect((await save(api, { sevenDays: true, oneDay: true, rentDay: false, email: 'x@example.test' })).status()).toBe(400);

  const saved = await (await save(api, { sevenDays: false, oneDay: true, rentDay: true })).json();
  expect(saved.reminders).toEqual({ sevenDays: false, oneDay: true, rentDay: true });
  expect((await (await api.get('/api/settings')).json()).reminders).toEqual(saved.reminders);

  const anon = await request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { origin: BASE_URL } });
  expect((await anon.get('/api/settings')).status()).toBe(401);
  expect((await save(anon, { sevenDays: true, oneDay: true, rentDay: true })).status()).toBe(401);
});

test('API: the tick twice sends one rent reminder, 7 days before', async () => {
  const { api, tenancy } = await setup();
  // 25 January 2027 is 7 days before rent on 1 February.
  expect(await tick(tenancy.id, '2027-01-25')).toEqual({ emails: 1, items: 1, failed: 0 });
  expect(await tick(tenancy.id, '2027-01-25')).toEqual({ emails: 0, items: 0, failed: 0 });

  const emails = await outbox(api);
  expect(emails).toHaveLength(1);
  expect(emails[0].subject).toBe('Reminder: Rent in 7 days (Flat 2)');
  expect(emails[0].text).toContain('Hi Sam Taylor');
  expect(emails[0].text).toContain('1 February 2027');
  expect(emails[0].text).toContain('Rent of £1,150 is due');
  expect(emails[0].text).toContain(`${BASE_URL}/settings`);
  expect(emails[0].text).toContain('not legal advice');
  expect(emails[0].text).toMatch(/shelter/);

  // A day with nothing due sends nothing.
  expect(await tick(tenancy.id, '2027-01-26')).toEqual({ emails: 0, items: 0, failed: 0 });
});

test('API: key dates get a reminder the day before, with what they mean', async () => {
  const { api, tenancy } = await setup();
  await api.post(`/api/tenancies/${tenancy.id}/key-dates`, {
    data: { kind: 'INSPECTION', date: '2027-03-10', title: 'Inspection visit' },
  });
  expect((await tick(tenancy.id, '2027-03-09')).items).toBe(1);
  const [email] = await outbox(api);
  expect(email.subject).toBe('Reminder: Inspection tomorrow (Flat 2)');
  expect(email.text).toContain('Inspection visit');
  expect(email.text).toContain('10 March 2027');

  // Rule dates carry their explanation and source (earliest rent increase,
  // 12 months after the start: 1 June 2027).
  expect((await tick(tenancy.id, '2027-05-25')).items).toBe(2); // rent on 1 June too
  const texts = (await outbox(api)).map((m) => m.text).join('\n');
  expect(texts).toContain('What it means:');
});

test('API: a reminder turned off is not sent; rent day is optional', async () => {
  const { api, tenancy } = await setup();
  await save(api, { sevenDays: false, oneDay: false, rentDay: false });
  expect(await tick(tenancy.id, '2027-01-25')).toEqual({ emails: 0, items: 0, failed: 0 });
  expect(await tick(tenancy.id, '2027-01-31')).toEqual({ emails: 0, items: 0, failed: 0 });
  expect(await tick(tenancy.id, '2027-02-01')).toEqual({ emails: 0, items: 0, failed: 0 });
  expect(await outbox(api)).toEqual([]);

  await save(api, { sevenDays: false, oneDay: false, rentDay: true });
  expect((await tick(tenancy.id, '2027-02-01')).emails).toBe(1);
  const [email] = await outbox(api);
  expect(email.subject).toBe('Reminder: Rent today (Flat 2)');
});

test("UI: Settings shows the reminders and saves a change", async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Email address').fill(newEmail());
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();

  await page.getByRole('link', { name: 'Settings' }).first().click();
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  const seven = page.getByRole('switch', { name: '7 days before' });
  const rentDay = page.getByRole('switch', { name: 'On rent day' });
  await expect(seven).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('switch', { name: '1 day before' })).toHaveAttribute('aria-checked', 'true');
  await expect(rentDay).toHaveAttribute('aria-checked', 'false');

  await rentDay.click();
  await expect(page.getByText('Saved')).toBeVisible();
  await expect(rentDay).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(page.getByRole('switch', { name: 'On rent day' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('region', { name: 'Flatmates' })).toContainText('Invite a flatmate');
});
