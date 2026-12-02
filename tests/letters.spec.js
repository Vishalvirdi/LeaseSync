// Stage 9: forwarded letters (AI_MODE=fake) and the hourly tick.
// Emails arrive through POST /api/test/inbound (tests only), as if Gmail had
// received them; the tick never reads a real inbox in tests.
import { test, expect, request } from '@playwright/test';
import { registeredClient, newEmail, PASSWORD, FLAT } from './helpers.js';
import { makeEml, RENT_OK_BODY, RENT_SHORT_BODY } from './fixtures/email.js';
import { makePdf } from './fixtures/pdf.js';
import { BASE_URL, TICK_SECRET } from '../playwright.config.js';
import { findToken, inboxAddress } from '../server/src/lib/email.js';

// A logged-in client with a tenancy (made up) and its forwarding address.
async function setup() {
  const { api } = await registeredClient(); // account name: Sam Taylor
  const { tenancy } = await (await api.post('/api/tenancies', { data: FLAT })).json();
  const inbox = await (await api.get(`/api/tenancies/${tenancy.id}/inbox`)).json();
  return { api, tenancy, address: inbox.address };
}

const inbound = (api, eml) => api.post('/api/test/inbound', { data: { eml } });
const docsOf = async (api, tenancyId) => (await (await api.get(`/api/tenancies/${tenancyId}/documents`)).json()).documents;
const byKey = (terms) => Object.fromEntries(terms.map((t) => [t.key, t]));

async function confirmAll(api, base, terms) {
  let body;
  for (const t of terms) body = await (await api.post(`${base}/terms/${t.id}/confirm`, { data: {} })).json();
  return body;
}

test('API: each tenancy gets a private forwarding address; "new address" replaces it', async () => {
  const { api, tenancy, address } = await setup();
  expect(address).toMatch(/^leasesync\.in\+[a-z2-7]{10}@gmail\.com$/);
  // Same address every time it's asked for.
  expect((await (await api.get(`/api/tenancies/${tenancy.id}/inbox`)).json()).address).toBe(address);

  const replaced = await (await api.post(`/api/tenancies/${tenancy.id}/inbox/new`, { data: {} })).json();
  expect(replaced.address).not.toBe(address);
  // Mail to the old address is now ignored.
  expect((await (await inbound(api, makeEml({ to: address, body: RENT_SHORT_BODY }))).json()).status).toBe('unknown');

  const stranger = await registeredClient();
  expect((await stranger.api.get(`/api/tenancies/${tenancy.id}/inbox`)).status()).toBe(404);
  expect((await stranger.api.post(`/api/tenancies/${tenancy.id}/inbox/new`, { data: {} })).status()).toBe(404);
});

test("API: an emailed rent increase with 7 weeks' notice is flagged", async () => {
  const { api, tenancy, address } = await setup();
  const res = await inbound(api, makeEml({ to: `Sam's LeaseSync <${address}>`, subject: 'Fwd: Notice of rent increase', body: RENT_SHORT_BODY }));
  expect(await res.json()).toMatchObject({ status: 'created' });

  const [doc] = await docsOf(api, tenancy.id);
  expect(doc).toMatchObject({ kind: 'LETTER', status: 'NEW', fromEmail: true, name: 'Email: Notice of rent increase', pageCount: 1 });

  // Personal details were removed before saving.
  const { pages } = await (await api.get(`/api/tenancies/${tenancy.id}/documents/${doc.id}`)).json();
  expect(pages[0].text).toContain('[TENANT_1]');
  expect(pages[0].text).toContain('[PHONE]');
  expect(pages[0].text).not.toContain('Sam Taylor');
  expect(pages[0].text).not.toContain('07700');

  // Read it, then confirm what was read.
  const base = `/api/tenancies/${tenancy.id}/documents/${doc.id}`;
  const read = await (await api.post(`${base}/extract`, { data: {} })).json();
  const terms = byKey(read.terms);
  expect(Object.keys(terms).sort()).toEqual(['letterDate', 'letterKind', 'newRentFrom', 'newRentPence']);
  expect(terms.letterKind.value).toBe('RENT_INCREASE');
  expect(terms.newRentFrom).toMatchObject({ value: '2027-08-19', page: 1 });
  expect(read.flags).toEqual([]); // nothing is checked until confirmed

  const after = await confirmAll(api, base, read.terms);
  expect(after.flags.map((f) => f.kind)).toEqual(['NOTICE_TOO_SHORT']);
  expect(after.flags[0].explanation).toContain('less than 2 months');
  expect(after.flags[0].source.url).toMatch(/shelter/);

  // It shows on Clause checks (as a letter, not a clause) and on Home.
  const checks = await (await api.get(`/api/tenancies/${tenancy.id}/checks`)).json();
  expect(checks.flags).toEqual([]);
  expect(checks.letterFlags.map((f) => f.kind)).toEqual(['NOTICE_TOO_SHORT']);
  const home = await (await api.get(`/api/dashboard?tenancyId=${tenancy.id}`)).json();
  expect(home).toMatchObject({ flagsCount: 0, letterWarnings: [{ documentId: doc.id }] });

  // The new rent date is on the calendar.
  const cal = await (await api.get(`/api/tenancies/${tenancy.id}/calendar?from=2027-08-01&to=2027-08-31`)).json();
  expect(JSON.stringify(cal)).toContain('New rent starts (£1,250)');
});

test("API: a rent increase with enough notice isn't flagged", async () => {
  const { api, tenancy, address } = await setup();
  await inbound(api, makeEml({ to: address, body: RENT_OK_BODY }));
  const [doc] = await docsOf(api, tenancy.id);
  const base = `/api/tenancies/${tenancy.id}/documents/${doc.id}`;
  const read = await (await api.post(`${base}/extract`, { data: {} })).json();
  const after = await confirmAll(api, base, read.terms);
  expect(after.flags).toEqual([]);
  expect((await (await api.get(`/api/tenancies/${tenancy.id}/checks`)).json()).letterFlags).toEqual([]);
});

test('API: the same email twice gives one document; unknown addresses are skipped', async () => {
  const { api, tenancy, address } = await setup();
  const eml = makeEml({ to: address, body: RENT_SHORT_BODY, messageId: `<same-${Date.now()}@agent.example>` });
  expect((await (await inbound(api, eml)).json()).status).toBe('created');
  expect((await (await inbound(api, eml)).json()).status).toBe('duplicate');
  expect(await docsOf(api, tenancy.id)).toHaveLength(1);

  // No token, or a token nobody has: nothing is saved anywhere.
  expect((await (await inbound(api, makeEml({ to: 'leasesync.in@gmail.com', body: RENT_SHORT_BODY }))).json()).status).toBe('unknown');
  expect((await (await inbound(api, makeEml({ to: 'leasesync.in+aaaaaaaaaa@gmail.com', body: RENT_SHORT_BODY }))).json()).status).toBe('unknown');
  expect(await docsOf(api, tenancy.id)).toHaveLength(1);
});

test('API: PDF attachments are read as extra pages', async () => {
  const { api, tenancy, address } = await setup();
  const pdf = makePdf([['Rent increase notice, page one of the attached letter.'], ['Page two of the attached letter, with more text.']]);
  await inbound(api, makeEml({ to: address, body: 'Please see the attached letter about your rent.', pdf }));
  const [doc] = await docsOf(api, tenancy.id);
  expect(doc.pageCount).toBe(3);
  const { pages } = await (await api.get(`/api/tenancies/${tenancy.id}/documents/${doc.id}`)).json();
  expect(pages[1].text).toContain('page one of the attached letter');
});

test('API: the tick needs the secret, then reads waiting letters', async () => {
  const machine = await request.newContext({ baseURL: BASE_URL }); // no Origin, no session
  expect((await machine.post('/api/cron/tick', { data: {} })).status()).toBe(401);
  expect((await machine.post('/api/cron/tick', { data: {}, headers: { 'x-tick-secret': 'wrong-secret-0123456789' } })).status()).toBe(401);

  const { api, tenancy, address } = await setup();
  await inbound(api, makeEml({ to: address, body: RENT_SHORT_BODY }));
  // onlyTenancyId (tests only) keeps the tick away from other tests' documents.
  const res = await machine.post('/api/cron/tick', {
    data: { onlyTenancyId: tenancy.id },
    headers: { 'x-tick-secret': TICK_SECRET },
  });
  expect(res.status()).toBe(200);
  const report = await res.json();
  expect(report.inbox).toEqual({ skipped: true }); // no Gmail in tests
  expect(report.documents).toEqual({ read: 1, failed: 0, busy: false });

  const [doc] = await docsOf(api, tenancy.id);
  expect(doc.status).toBe('DONE');
  const terms = (await (await api.get(`/api/tenancies/${tenancy.id}/documents/${doc.id}/terms`)).json()).terms;
  expect(terms.map((t) => t.key)).toContain('newRentFrom');
});

test('Logic: the "+token" is found in any recipient; addresses are built from INBOX_ADDRESS', () => {
  expect(findToken(['someone@example.com', 'leasesync.in+k3v7q2m9xa@gmail.com'])).toBe('k3v7q2m9xa');
  expect(findToken(['LeaseSync.In+K3V7Q2M9XA@gmail.com'])).toBe('k3v7q2m9xa');
  expect(findToken(['leasesync.in@gmail.com', 'a+short@gmail.com'])).toBeNull();
  const saved = process.env.INBOX_ADDRESS;
  process.env.INBOX_ADDRESS = 'leasesync.in@gmail.com';
  expect(inboxAddress('k3v7q2m9xa')).toBe('leasesync.in+k3v7q2m9xa@gmail.com');
  delete process.env.INBOX_ADDRESS;
  expect(inboxAddress('k3v7q2m9xa')).toBeNull();
  if (saved !== undefined) process.env.INBOX_ADDRESS = saved;
});

test("UI: forward a letter, read it in Review, confirm it, see the warning", async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email address').fill(newEmail());
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();
  const origin = new URL(page.url()).origin;
  await page.request.post('/api/tenancies', { data: FLAT, headers: { origin } });

  // The forwarding address is on Documents.
  await page.getByRole('link', { name: 'Documents' }).first().click();
  const address = page.getByTestId('inbox-address');
  await expect(address).toHaveText(/^leasesync\.in\+[a-z2-7]{10}@gmail\.com$/);
  await page.request.post('/api/test/inbound', {
    headers: { origin },
    data: { eml: makeEml({ to: await address.textContent(), body: RENT_SHORT_BODY }) },
  });

  await page.reload();
  await expect(page.getByText('Letter (emailed)')).toBeVisible();
  await page.getByRole('link', { name: 'Review letter' }).click();
  await page.getByRole('button', { name: 'Read letter with AI' }).click();
  await expect(page.getByRole('listitem', { name: 'What the letter is about' })).toContainText('Rent increase notice');

  for (const label of ['What the letter is about', 'Date of the letter', 'New rent', 'New rent starts']) {
    await page.getByRole('button', { name: `Confirm ${label}`, exact: true }).click();
  }
  const check = page.getByRole('region', { name: 'Rent increase check' });
  await expect(check).toContainText('may not follow the rules');
  await expect(page.getByTestId('letter-flag')).toContainText("less than 2 months' notice");

  // Home points to it too.
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page.getByTestId('letter-warning-card')).toContainText('A rent increase letter may not follow the rules');
});
