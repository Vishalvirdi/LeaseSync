// Stage 6: key terms read by AI (AI_MODE=fake), checked, and reviewed.
import { test, expect } from '@playwright/test';
import { registeredClient, newEmail, PASSWORD, FLAT } from './helpers.js';
import { makeAgreement, makeTermsAgreement } from './fixtures/pdf.js';

// Logged-in client + a tenancy with DIFFERENT basics from the agreement, so
// we can see confirmed terms overwrite them.
async function setup(fixture = 'extract-good', kind = 'AGREEMENT') {
  const { api } = await registeredClient(); // account name: Sam Taylor
  const { tenancy } = await (await api.post('/api/tenancies', {
    data: { ...FLAT, rentPence: 90000, rentDueDay: 15, depositPence: null, depositScheme: null },
  })).json();
  const up = await api.post(`/api/tenancies/${tenancy.id}/documents`, {
    multipart: {
      kind,
      names: 'Pat Morgan',
      files: { name: 'agreement.pdf', mimeType: 'application/pdf', buffer: makeTermsAgreement(fixture) },
    },
  });
  expect(up.status()).toBe(201);
  const doc = (await up.json()).documents[0];
  const base = `/api/tenancies/${tenancy.id}/documents/${doc.id}`;
  return { api, tenancy, doc, base };
}

const byKey = (terms) => Object.fromEntries(terms.map((t) => [t.key, t]));

test('API: an agreement gives terms; each has a quote found on its page', async () => {
  const { api, base } = await setup('extract-good');
  const res = await api.post(`${base}/extract`, { data: {} });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.dropped).toBe(0);
  expect(body.document.status).toBe('DONE');
  const terms = byKey(body.terms);
  expect(Object.keys(terms)).toHaveLength(15);
  expect(terms.rentPence).toMatchObject({ value: 115000, page: 2, status: 'PENDING', fillsTenancy: true });
  expect(terms.rentDueDay).toMatchObject({ value: 1, page: 2 });
  expect(terms.startDate.value).toBe('2026-06-01');
  expect(terms.pets).toMatchObject({ value: "No pets without the landlord's written permission.", fillsTenancy: false });
  expect(terms.breakClause.value).toBe(true);
  expect(body.progress).toEqual({ total: 15, confirmed: 0, skipped: 0 });

  // Same terms come back from GET.
  expect((await (await api.get(`${base}/terms`)).json()).terms).toHaveLength(15);
});

test('API: a term with a made-up quote, a wrong page or an impossible value is dropped', async () => {
  const { api, base } = await setup('extract-bad-quote');
  const body = await (await api.post(`${base}/extract`, { data: {} })).json();
  // Invented rent quote, rent due day 45, deposit quoted from the wrong page.
  expect(body.dropped).toBe(3);
  expect(body.terms.map((t) => t.key)).toEqual(['startDate']);
});

test('API: low-confidence terms are flagged "check this"', async () => {
  const { api, base } = await setup('extract-good');
  const terms = byKey((await (await api.post(`${base}/extract`, { data: {} })).json()).terms);
  expect(terms.depositScheme).toMatchObject({ confidence: 0.62, checkThis: true });
  expect(terms.rentPence.checkThis).toBe(false);
});

test('API: confirming fills the tenancy; editing checks the value; skipping changes nothing', async () => {
  const { api, tenancy, base } = await setup('extract-good');
  const terms = byKey((await (await api.post(`${base}/extract`, { data: {} })).json()).terms);

  // Nothing reaches the tenancy until confirmed.
  let t = (await (await api.get(`/api/tenancies/${tenancy.id}`)).json()).tenancy;
  expect(t).toMatchObject({ rentPence: 90000, rentDueDay: 15, depositPence: null });

  expect((await api.post(`${base}/terms/${terms.rentPence.id}/confirm`, { data: {} })).status()).toBe(200);
  expect((await api.post(`${base}/terms/${terms.rentDueDay.id}/confirm`, { data: {} })).status()).toBe(200);
  // Edit: the AI read 1,326 pounds; the user corrects it.
  const bad = await api.post(`${base}/terms/${terms.depositPence.id}/confirm`, { data: { value: 'lots' } });
  expect(bad.status()).toBe(400);
  const edited = await api.post(`${base}/terms/${terms.depositPence.id}/confirm`, { data: { value: 140000 } });
  const editedBody = await edited.json();
  expect(byKey(editedBody.terms).depositPence).toMatchObject({ value: 140000, aiValue: 132600, edited: true, status: 'CONFIRMED' });
  // Skip the scheme.
  await api.post(`${base}/terms/${terms.depositScheme.id}/skip`, { data: {} });
  // A text term confirms without touching the tenancy.
  await api.post(`${base}/terms/${terms.pets.id}/confirm`, { data: {} });

  t = (await (await api.get(`/api/tenancies/${tenancy.id}`)).json()).tenancy;
  expect(t).toMatchObject({ rentPence: 115000, rentDueDay: 1, depositPence: 140000, depositScheme: null });

  const progress = (await (await api.get(`${base}/terms`)).json()).progress;
  expect(progress).toEqual({ total: 15, confirmed: 4, skipped: 1 });
});

test('API: weekly rent with a due day over 7 is refused when confirming', async () => {
  const { api, base } = await setup('extract-good');
  const terms = byKey((await (await api.post(`${base}/extract`, { data: {} })).json()).terms);
  // Tenancy due day is 15: switching to weekly would make no sense.
  const res = await api.post(`${base}/terms/${terms.rentFrequency.id}/confirm`, { data: { value: 'WEEKLY' } });
  expect(res.status()).toBe(400);
  expect((await res.json()).error).toMatch(/weekday/);
});

test('API: busy AI keeps the document NEW for a retry; a broken answer marks it FAILED', async () => {
  const busy = await setup('busy');
  const r1 = await busy.api.post(`${busy.base}/extract`, { data: {} });
  expect(r1.status()).toBe(503);
  expect((await r1.json()).retry).toBe(true);
  expect((await (await busy.api.get(`${busy.base}/terms`)).json()).document.status).toBe('NEW');

  const broken = await setup('extract-broken');
  const r2 = await broken.api.post(`${broken.base}/extract`, { data: {} });
  expect(r2.status()).toBe(502);
  expect((await (await broken.api.get(`${broken.base}/terms`)).json()).document.status).toBe('FAILED');
});

test('API: a letter is read as a letter (not as agreement terms); another household gets 404 everywhere', async () => {
  const letter = await setup('extract-good', 'LETTER');
  const read = await letter.api.post(`${letter.base}/extract`, { data: {} });
  expect(read.status()).toBe(200);
  expect((await read.json()).terms).toEqual([]); // the agreement's fixture marker means nothing to a letter

  const alice = await setup('extract-good');
  const terms = (await (await alice.api.post(`${alice.base}/extract`, { data: {} })).json()).terms;
  const bob = await registeredClient();
  expect((await bob.api.get(`${alice.base}/terms`)).status()).toBe(404);
  expect((await bob.api.post(`${alice.base}/extract`, { data: {} })).status()).toBe(404);
  expect((await bob.api.post(`${alice.base}/terms/${terms[0].id}/confirm`, { data: {} })).status()).toBe(404);
  expect((await bob.api.post(`${alice.base}/terms/${terms[0].id}/skip`, { data: {} })).status()).toBe(404);
  // A term id from another document is also a 404.
  expect((await alice.api.post(`${letter.base}/terms/${terms[0].id}/confirm`, { data: {} })).status()).toBe(404);
});

test('API: an agreement with nothing to find gives zero terms (not an error)', async () => {
  const { api } = await registeredClient();
  const { tenancy } = await (await api.post('/api/tenancies', { data: FLAT })).json();
  const up = await api.post(`/api/tenancies/${tenancy.id}/documents`, {
    multipart: { files: { name: 'plain.pdf', mimeType: 'application/pdf', buffer: makeAgreement(2) } },
  });
  const doc = (await up.json()).documents[0];
  const res = await api.post(`/api/tenancies/${tenancy.id}/documents/${doc.id}/extract`, { data: {} });
  expect(res.status()).toBe(200);
  expect((await res.json()).terms).toEqual([]);
});

test('UI: switching agreement in Review shows that agreement\'s terms', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email address').fill(newEmail());
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();
  const origin = new URL(page.url()).origin;
  const { tenancy } = await (await page.request.post('/api/tenancies', { data: FLAT, headers: { origin } })).json();
  // Two agreements: one fully read, one where only the start date survives.
  for (const [name, fixture] of [['good.pdf', 'extract-good'], ['partial.pdf', 'extract-bad-quote']]) {
    const up = await page.request.post(`/api/tenancies/${tenancy.id}/documents`, {
      headers: { origin },
      multipart: { files: { name, mimeType: 'application/pdf', buffer: makeTermsAgreement(fixture) } },
    });
    const doc = (await up.json()).documents[0];
    await page.request.post(`/api/tenancies/${tenancy.id}/documents/${doc.id}/extract`, { headers: { origin }, data: {} });
  }

  await page.goto('/review');
  const picker = page.getByRole('combobox', { name: 'Document' });
  await picker.selectOption({ label: 'good.pdf (4 pages)' });
  await expect(page.getByTestId('progress')).toHaveText('0 of 15 terms confirmed');
  await picker.selectOption({ label: 'partial.pdf (4 pages)' });
  await expect(page.getByTestId('progress')).toHaveText('0 of 1 terms confirmed');
  await expect(page.getByRole('listitem', { name: 'Start date' })).toBeVisible();
  await expect(page.getByRole('listitem', { name: 'Rent amount' })).toHaveCount(0);
  await expect(page.getByTestId('page-loader')).toHaveCount(0); // loader gone afterwards
});

test('UI: if the AI is busy, the progress card says so and offers Try again', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email address').fill(newEmail());
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();
  const origin = new URL(page.url()).origin;
  await page.request.post('/api/tenancies', { data: FLAT, headers: { origin } });

  await page.getByRole('link', { name: 'Documents' }).first().click();
  await page.getByLabel('Choose files').setInputFiles({
    name: 'agreement.pdf', mimeType: 'application/pdf', buffer: makeTermsAgreement('busy'),
  });
  await page.getByRole('button', { name: 'Upload and read' }).click();

  const progress = page.getByRole('region', { name: 'Progress' });
  await expect(progress.getByText('Something needs your attention')).toBeVisible();
  await expect(page.getByTestId('progress-message')).toContainText('very busy');
  // Upload steps are done; the AI step is the one that needs attention.
  await expect(progress.getByText('(done)')).toHaveCount(3);
  await expect(progress.getByRole('button', { name: 'Try again' })).toBeVisible();
  // The document itself was saved.
  await expect(page.getByRole('button', { name: 'agreement.pdf', exact: true })).toBeVisible();
});

test('UI: upload an agreement, review terms beside the page, confirm one, edit one', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email address').fill(newEmail());
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();
  const origin = new URL(page.url()).origin;
  await page.request.post('/api/tenancies', {
    data: { ...FLAT, rentPence: 90000, rentDueDay: 15 }, headers: { origin },
  });

  // Upload: the AI reads it straight after.
  await page.getByRole('link', { name: 'Documents' }).first().click();
  await page.getByLabel('Choose files').setInputFiles({
    name: 'agreement.pdf', mimeType: 'application/pdf', buffer: makeTermsAgreement('extract-good'),
  });
  await page.getByLabel(/Other names to hide/).fill('Pat Morgan');
  await page.getByRole('button', { name: 'Upload and read' }).click();
  // The progress card ticks through its steps, then offers Review.
  const progress = page.getByRole('region', { name: 'Progress' });
  await expect(progress).toBeVisible();
  await expect(page.getByTestId('progress-message')).toHaveText('15 key terms are ready to review.');
  await expect(progress.getByText('(done)')).toHaveCount(5);

  await progress.getByRole('link', { name: 'Review terms' }).click();
  await expect(page.getByRole('heading', { name: 'Review extracted terms' })).toBeVisible();
  await expect(page.getByTestId('progress')).toHaveText('0 of 15 terms confirmed');

  // Rent: its quote is highlighted on page 2.
  const rent = page.getByRole('listitem', { name: 'Rent amount' });
  await expect(rent.getByTestId('term-value')).toHaveText('£1,150');
  await rent.getByRole('button').first().click();
  await expect(page.getByRole('region', { name: 'Agreement page' })).toContainText('Page 2 of 4');
  await expect(page.getByTestId('review-page').locator('mark'))
    .toHaveText('The Tenant will pay rent of 1,150 pounds per calendar month');

  // Low confidence badge.
  await expect(page.getByRole('listitem', { name: 'Deposit scheme' }).getByText('Check this')).toBeVisible();

  // Confirm rent; edit the due day.
  await page.getByRole('button', { name: 'Confirm Rent amount' }).click();
  await expect(rent.getByText('Confirmed')).toBeVisible();
  await page.getByRole('button', { name: 'Edit Rent due day' }).click();
  await page.getByLabel('New value for Rent due day').fill('2');
  await page.getByRole('button', { name: 'Save and confirm' }).click();
  await expect(page.getByRole('listitem', { name: 'Rent due day' }).getByText('Confirmed (edited)')).toBeVisible();
  await expect(page.getByTestId('progress')).toHaveText('2 of 15 terms confirmed');

  // The tenancy now has the confirmed values.
  await page.getByRole('link', { name: 'My tenancies' }).click();
  const tile = page.getByRole('article', { name: 'Flat 2' });
  await expect(tile).toContainText('£1,150');
  await expect(tile).toContainText('On the 2nd of each month');
});
