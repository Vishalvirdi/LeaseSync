// Stage 12: privacy. "Delete account" deletes everything, "Download my data",
// tenancies marked ended, and the public privacy page. Made-up data only.
import { test, expect, request } from '@playwright/test';
import { apiClient, registeredClient, newEmail, PASSWORD, FLAT } from './helpers.js';
import { makeTermsAgreement } from './fixtures/pdf.js';
import { extractText, getDocumentProxy } from 'unpdf';
import { BASE_URL, TICK_SECRET } from '../playwright.config.js';

// An owner with a tenancy holding a bit of everything: a read agreement
// (pages and terms), a key date, a confirmed term's flag, an invite and a
// reminder log.
async function fullAccount() {
  const { api, email } = await registeredClient(); // Sam Taylor
  const { tenancy } = await (await api.post('/api/tenancies', { data: FLAT })).json();
  const up = await api.post(`/api/tenancies/${tenancy.id}/documents`, {
    multipart: { kind: 'AGREEMENT', files: { name: 'agreement.pdf', mimeType: 'application/pdf', buffer: makeTermsAgreement('extract-good') } },
  });
  expect(up.status()).toBe(201);
  const doc = (await up.json()).documents[0];
  const read = await (await api.post(`/api/tenancies/${tenancy.id}/documents/${doc.id}/extract`, { data: {} })).json();
  expect(read.terms.length).toBeGreaterThan(0);
  await api.post(`/api/tenancies/${tenancy.id}/key-dates`, { data: { kind: 'INSPECTION', date: '2027-03-10', title: 'Inspection visit' } });
  await api.post('/api/household/invites', { data: {} });
  const machine = await request.newContext({ baseURL: BASE_URL });
  await machine.post('/api/cron/tick', { data: { onlyTenancyId: tenancy.id, today: '2027-01-25' }, headers: { 'x-tick-secret': TICK_SECRET } });

  const me = (await (await api.get('/api/auth/me')).json()).user;
  const householdId = (await (await api.get('/api/household')).json()).households.find((h) => h.current).id;
  return { api, email, tenancy, doc, ids: { userId: me.id, householdId, tenancyId: tenancy.id } };
}

const rows = async (ids) => (await (await (await apiClient()).post('/api/test/rows', { data: ids })).json());

test('API: "Delete account" deletes everything, and needs the password', async () => {
  const { api, email, ids } = await fullAccount();

  // A second login (another device) for the same account.
  const other = await apiClient();
  expect((await other.post('/api/auth/login', { data: { email, password: PASSWORD } })).status()).toBe(200);

  const before = await rows(ids);
  for (const key of ['users', 'households', 'tenancies', 'documents', 'pages', 'terms', 'keyDates', 'invites', 'reminderLogs']) {
    expect(before[key], key).toBeGreaterThan(0);
  }
  expect(before.sessions).toBe(2);

  expect((await api.delete('/api/account', { data: { password: 'Wrong-Password-1!' } })).status()).toBe(403);
  expect((await api.delete('/api/account', { data: {} })).status()).toBe(400);
  expect((await rows(ids)).users).toBe(1);

  expect((await api.delete('/api/account', { data: { password: PASSWORD } })).status()).toBe(204);

  expect(await rows(ids)).toEqual({
    users: 0, memberships: 0, households: 0, tenancies: 0, documents: 0, pages: 0, terms: 0,
    keyDates: 0, flags: 0, invites: 0, reminderLogs: 0, sessions: 0,
  });
  // Both sessions are logged out, and the email can't log in.
  expect((await api.get('/api/auth/me')).status()).toBe(401);
  expect((await other.get('/api/auth/me')).status()).toBe(401);
  const login = await (await apiClient()).post('/api/auth/login', { data: { email, password: PASSWORD } });
  expect(login.status()).toBe(401);
});

test("API: a flatmate deleting their account leaves the owner's household alone", async () => {
  const { api, tenancy } = await fullAccount();
  const { url } = await (await api.post('/api/household/invites', { data: {} })).json();
  const alex = await registeredClient();
  await alex.api.post(`/api/invites/${url.split('/join/')[1]}/accept`, { data: {} });

  expect((await alex.api.delete('/api/account', { data: { password: PASSWORD } })).status()).toBe(204);
  expect((await api.get(`/api/tenancies/${tenancy.id}`)).status()).toBe(200);
  const { members } = await (await api.get('/api/household')).json();
  expect(members.map((m) => m.name)).toEqual(['Sam Taylor']);
});

test('API: "Download my data" has the account and tenancy, never the password hash', async () => {
  const { api, email, tenancy } = await fullAccount();
  const res = await api.get('/api/account/export');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-disposition']).toMatch(/^attachment; filename="leasesync-data-\d{4}-\d{2}-\d{2}\.json"$/);
  const body = await res.json();
  expect(body.account).toMatchObject({ name: 'Sam Taylor', email, reminders: { sevenDays: true, oneDay: true, rentDay: false } });
  const [household] = body.households;
  expect(household.yourRole).toBe('OWNER');
  const [t] = household.tenancies;
  expect(t).toMatchObject({ nickname: tenancy.nickname, rentPence: FLAT.rentPence });
  expect(t.keyDates.map((k) => k.title)).toContain('Inspection visit');
  expect(t.documents[0].pages.length).toBeGreaterThan(0);
  expect(t.documents[0].terms.length).toBeGreaterThan(0);
  const text = JSON.stringify(body);
  expect(text).not.toMatch(/passwordHash|\$argon2/);
  expect(text).not.toContain('tokenHash');

  const anon = await apiClient();
  expect((await anon.get('/api/account/export')).status()).toBe(401);
});

test('API: "Download my data" as a PDF has the account, tenancy, dates, terms and page text', async () => {
  const { api, email, tenancy } = await fullAccount();
  const res = await api.get('/api/account/export.pdf');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toBe('application/pdf');
  expect(res.headers()['content-disposition']).toMatch(/^attachment; filename="leasesync-data-\d{4}-\d{2}-\d{2}\.pdf"$/);
  const bytes = await res.body();
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');

  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const { text, totalPages } = await extractText(pdf, { mergePages: true });
  expect(totalPages).toBeGreaterThan(1);
  for (const expected of ['Your data', 'Sam Taylor', email, `Tenancy: ${tenancy.nickname}`, 'Inspection visit', 'Rent amount', 'Page 1', `Page 1 of ${totalPages}`, 'not legal advice']) {
    expect(text, expected).toContain(expected);
  }
  expect(text).not.toMatch(/\$argon2/);

  const anon = await apiClient();
  expect((await anon.get('/api/account/export.pdf')).status()).toBe(401);
});

test('API: a tenancy marked ended loses its document text 90 days later', async () => {
  const { api, tenancy, doc } = await fullAccount();
  const base = `/api/tenancies/${tenancy.id}`;

  // Only the owner can mark it ended.
  const { url } = await (await api.post('/api/household/invites', { data: {} })).json();
  const alex = await registeredClient();
  await alex.api.post(`/api/invites/${url.split('/join/')[1]}/accept`, { data: {} });
  expect((await alex.api.put(`${base}/status`, { data: { status: 'ENDED' } })).status()).toBe(403);
  expect((await api.put(`${base}/status`, { data: { status: 'GONE' } })).status()).toBe(400);

  const ended = await (await api.put(`${base}/status`, { data: { status: 'ENDED' } })).json();
  expect(ended.tenancy.status).toBe('ENDED');
  expect(ended.tenancy.endedAt).toBeTruthy();

  const tick = async () => (await (await request.newContext({ baseURL: BASE_URL })).post('/api/cron/tick', {
    data: { onlyTenancyId: tenancy.id }, headers: { 'x-tick-secret': TICK_SECRET },
  })).json();
  const pageCount = async () => (await (await api.get(`${base}/documents/${doc.id}`)).json()).pages.length;

  // Not yet: it only ended today.
  await tick();
  expect(await pageCount()).toBeGreaterThan(0);

  // 91 days later, the text goes; confirmed terms and dates stay.
  await api.post('/api/test/backdate-ended', { data: { tenancyId: tenancy.id } });
  expect((await tick()).endedCleared).toBeGreaterThanOrEqual(1);
  expect(await pageCount()).toBe(0);
  expect((await (await api.get(`${base}/documents/${doc.id}/terms`)).json()).terms.length).toBeGreaterThan(0);

  // Active again: reminders and documents are kept again.
  const active = await (await api.put(`${base}/status`, { data: { status: 'ACTIVE' } })).json();
  expect(active.tenancy).toMatchObject({ status: 'ACTIVE', endedAt: null });
});

test('UI: the privacy page is public, and Settings can delete the account', async ({ page }) => {
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: 'Privacy', level: 1 })).toBeVisible();
  await expect(page.getByText(/made-up agreements only/i)).toBeVisible();

  await page.goto('/register');
  const email = newEmail();
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();

  await page.getByRole('link', { name: 'Settings' }).first().click();
  const privacy = page.getByRole('region', { name: 'Privacy' });
  const pdf = page.waitForEvent('download');
  await privacy.getByRole('button', { name: 'Download my data (PDF)' }).click();
  expect((await pdf).suggestedFilename()).toMatch(/^leasesync-data-\d{4}-\d{2}-\d{2}\.pdf$/);
  const json = page.waitForEvent('download');
  await privacy.getByRole('button', { name: 'Also as JSON' }).click();
  expect((await json).suggestedFilename()).toMatch(/^leasesync-data-\d{4}-\d{2}-\d{2}\.json$/);

  await privacy.getByRole('button', { name: 'Delete account' }).click();
  await privacy.getByLabel('Your password, to confirm').fill('Wrong-Password-1!');
  await privacy.getByRole('button', { name: 'Delete everything' }).click();
  await expect(privacy.getByRole('alert')).toContainText('password is not right');

  await privacy.getByLabel('Your password, to confirm').fill(PASSWORD);
  await privacy.getByRole('button', { name: 'Delete everything' }).click();
  await expect(page).toHaveURL(/\/login$/);

  // The account is gone.
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('Wrong email or password')).toBeVisible();
});

test('UI: an owner can mark a tenancy ended and active again', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Email address').fill(newEmail());
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();
  const origin = new URL(page.url()).origin;
  await page.request.post('/api/tenancies', { data: FLAT, headers: { origin } });

  await page.getByRole('link', { name: 'My tenancies' }).first().click();
  const tile = page.getByRole('article', { name: FLAT.nickname });
  await tile.getByRole('button', { name: 'Mark as ended' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mark as ended' }).click();
  await expect(tile).toContainText('Ended');
  await tile.getByRole('button', { name: 'Mark as active' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mark as active' }).click();
  await expect(tile).toContainText('Active');
});
