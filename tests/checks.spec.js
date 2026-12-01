// Stage 7: rule dates and flags are stored, recalculated and shown.
import { test, expect } from '@playwright/test';
import { registeredClient, newEmail, PASSWORD, FLAT } from './helpers.js';
import { makeTermsAgreement } from './fixtures/pdf.js';

async function withTenancy(overrides = {}) {
  const { api } = await registeredClient();
  const { tenancy } = await (await api.post('/api/tenancies', { data: { ...FLAT, ...overrides } })).json();
  return { api, tenancy, base: `/api/tenancies/${tenancy.id}` };
}
const ruleDates = async (api, base) => (await (await api.get(`${base}/checks`)).json()).ruleDates;

test('API: the earliest next rent increase is worked out, shown in the calendar, and recalculated', async () => {
  const { api, tenancy, base } = await withTenancy(); // starts 1 June 2026
  let dates = await ruleDates(api, base);
  expect(dates).toEqual([
    expect.objectContaining({ kind: 'RENT_INCREASE_EARLIEST', date: '2027-06-01', title: 'Earliest next rent increase' }),
  ]);
  expect(dates[0].note).toContain('12 months after your tenancy started');
  expect(dates[0].sourceUrl).toMatch(/shelter/);

  // It's a calendar date (source RULE), so it can't be deleted by hand.
  const cal = await (await api.get(`${base}/calendar?from=2027-05-15&to=2027-06-15`)).json();
  const event = cal.events.find((e) => e.kind === 'RENT_INCREASE_EARLIEST');
  expect(event).toMatchObject({ date: '2027-06-01', source: 'RULE' });
  expect((await api.delete(`${base}/key-dates/${event.id}`, { data: {} })).status()).toBe(404);

  // Recorded last increase on 1 Sep 2026: moves to 1 Sep 2027.
  const put = await api.put(`/api/tenancies/${tenancy.id}`, { data: { ...FLAT, lastRentIncrease: '2026-09-01' } });
  expect((await put.json()).tenancy.lastRentIncrease).toBe('2026-09-01');
  dates = await ruleDates(api, base);
  expect(dates[0]).toMatchObject({ date: '2027-09-01' });
  expect(dates[0].note).toContain('after the last increase');

  // A last increase before the tenancy started makes no sense.
  expect((await api.put(`/api/tenancies/${tenancy.id}`, { data: { ...FLAT, lastRentIncrease: '2025-01-01' } })).status()).toBe(400);
});

test('API: adding a gas safety check works out the next one; deleting it removes it', async () => {
  const { api, base } = await withTenancy();
  const add = await api.post(`${base}/key-dates`, { data: { kind: 'GAS_SAFETY', date: '2026-12-14', title: 'Gas safety check' } });
  const { keyDate } = await add.json();
  let gas = (await ruleDates(api, base)).find((d) => d.kind === 'GAS_SAFETY');
  expect(gas).toMatchObject({ date: '2027-12-14', title: 'Next gas safety check due' });
  expect(gas.sourceUrl).toMatch(/gov\.uk/);

  await api.delete(`${base}/key-dates/${keyDate.id}`, { data: {} });
  gas = (await ruleDates(api, base)).find((d) => d.kind === 'GAS_SAFETY');
  expect(gas).toBeUndefined();
});

test('API: confirmed fixed term, break and rent review clauses are flagged; skipping or re-reading clears them', async () => {
  const { api, base } = await withTenancy();
  const up = await api.post(`${base}/documents`, {
    multipart: { files: { name: 'agreement.pdf', mimeType: 'application/pdf', buffer: makeTermsAgreement('extract-good') } },
  });
  const doc = (await up.json()).documents[0];
  const terms = Object.fromEntries(
    (await (await api.post(`${base}/documents/${doc.id}/extract`, { data: {} })).json()).terms.map((t) => [t.key, t])
  );

  // Read but not confirmed: no flags yet.
  let checks = await (await api.get(`${base}/checks`)).json();
  expect(checks.flags).toEqual([]);
  expect(checks.terms).toEqual({ confirmed: 0, pending: 15 });

  for (const key of ['fixedTerm', 'breakClause', 'rentReview']) {
    await api.post(`${base}/documents/${doc.id}/terms/${terms[key].id}/confirm`, { data: {} });
  }
  checks = await (await api.get(`${base}/checks`)).json();
  expect(checks.rules).toBe('Rules: England, from 1 May 2026');
  expect(checks.flags.map((f) => f.kind)).toEqual(['FIXED_TERM', 'BREAK_CLAUSE', 'RENT_REVIEW']);
  expect(checks.flags[0]).toMatchObject({ page: 1, quote: 'is for a fixed term of 12 months', documentId: doc.id });
  expect(checks.flags[1].explanation).toContain("can't be used");
  expect((await (await api.get('/api/dashboard')).json()).flagsCount).toBe(3);

  // Editing a clause to "no" removes its flag.
  await api.post(`${base}/documents/${doc.id}/terms/${terms.rentReview.id}/confirm`, { data: { value: false } });
  checks = await (await api.get(`${base}/checks`)).json();
  expect(checks.flags.map((f) => f.kind)).toEqual(['FIXED_TERM', 'BREAK_CLAUSE']);

  // Reading again resets the terms, so the flags go until re-confirmed.
  await api.post(`${base}/documents/${doc.id}/extract`, { data: {} });
  expect((await (await api.get(`${base}/checks`)).json()).flags).toEqual([]);

  // Deleting the agreement clears them too.
  for (const key of ['fixedTerm']) {
    const fresh = (await (await api.get(`${base}/documents/${doc.id}/terms`)).json()).terms.find((t) => t.key === key);
    await api.post(`${base}/documents/${doc.id}/terms/${fresh.id}/confirm`, { data: {} });
  }
  expect((await (await api.get(`${base}/checks`)).json()).flags).toHaveLength(1);
  await api.delete(`${base}/documents/${doc.id}`, { data: {} });
  expect((await (await api.get(`${base}/checks`)).json()).flags).toEqual([]);
});

test('API: move-out planner and rent increase checker', async () => {
  const { api, base } = await withTenancy();
  const mo = await (await api.get(`${base}/move-out?leaveOn=2030-03-31`)).json();
  expect(mo).toMatchObject({ leaveOn: '2030-03-31', noticeBy: '2030-01-31', tooLate: false });
  expect(mo.explanation).toContain('31 January 2030');
  expect((await api.get(`${base}/move-out?leaveOn=2020-01-01`)).status()).toBe(400);
  expect((await api.get(`${base}/move-out?leaveOn=tomorrow`)).status()).toBe(400);

  // No last increase given: the tenancy start (1 Jun 2026) is used.
  const short = await (await api.post(`${base}/rent-increase-check`, {
    data: { letterDate: '2027-05-01', newRentFrom: '2027-06-15' },
  })).json();
  expect(short.lastIncrease).toBe('2026-06-01');
  expect(short.flags.map((f) => f.code)).toEqual(['NOTICE_TOO_SHORT']);

  const ok = await (await api.post(`${base}/rent-increase-check`, {
    data: { letterDate: '2027-03-01', newRentFrom: '2027-06-01', lastIncrease: '2026-06-01' },
  })).json();
  expect(ok.ok).toBe(true);

  const backwards = await api.post(`${base}/rent-increase-check`, { data: { letterDate: '2027-03-01', newRentFrom: '2027-02-01' } });
  expect(backwards.status()).toBe(400);
});

test("API: another household can't see or use your checks", async () => {
  const alice = await withTenancy();
  const bob = await registeredClient();
  expect((await bob.api.get(`${alice.base}/checks`)).status()).toBe(404);
  expect((await bob.api.get(`${alice.base}/move-out?leaveOn=2030-03-31`)).status()).toBe(404);
  expect((await bob.api.post(`${alice.base}/rent-increase-check`, {
    data: { letterDate: '2027-03-01', newRentFrom: '2027-06-01' },
  })).status()).toBe(404);
});

test('UI: clause checks, move-out planner (with calendar reminder) and rent checker', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email address').fill(newEmail());
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();
  const origin = new URL(page.url()).origin;
  const { tenancy } = await (await page.request.post('/api/tenancies', { data: FLAT, headers: { origin } })).json();
  const base = `/api/tenancies/${tenancy.id}`;
  const up = await page.request.post(`${base}/documents`, {
    headers: { origin },
    multipart: { files: { name: 'agreement.pdf', mimeType: 'application/pdf', buffer: makeTermsAgreement('extract-good') } },
  });
  const doc = (await up.json()).documents[0];
  const terms = (await (await page.request.post(`${base}/documents/${doc.id}/extract`, { headers: { origin }, data: {} })).json()).terms;
  const breakTerm = terms.find((t) => t.key === 'breakClause');
  await page.request.post(`${base}/documents/${doc.id}/terms/${breakTerm.id}/confirm`, { headers: { origin }, data: {} });

  // Home points to it.
  await page.reload();
  await expect(page.getByTestId('flags-card')).toContainText('1 clause may no longer apply');
  await page.getByRole('link', { name: 'Review clauses' }).click();

  await expect(page.getByRole('heading', { name: 'Clause checks & key dates' })).toBeVisible();
  const flag = page.getByRole('article', { name: 'Break clause may no longer apply' });
  await expect(flag).toContainText('Either party may end the tenancy after six months');
  await expect(flag).toContainText('Rules: England, from 1 May 2026');
  await expect(flag.getByRole('link', { name: "Read Shelter's guidance →" })).toHaveAttribute('href', /shelter/);
  await expect(page.getByRole('listitem', { name: 'Earliest next rent increase' }).getByTestId('rule-date')).toHaveText('1 Jun 2027');

  // Move-out planner.
  await page.getByLabel('I want to leave on').fill('2030-03-31');
  const result = page.getByTestId('move-out-result');
  await expect(result).toContainText('Give notice by 31 Jan 2030');
  await result.getByRole('button', { name: 'Add reminder to calendar' }).click();
  await expect(result.getByText('Added to your calendar.')).toBeVisible();
  const cal = await (await page.request.get(`${base}/calendar?from=2030-01-01&to=2030-02-28`)).json();
  expect(cal.events.map((e) => [e.date, e.kind])).toContainEqual(['2030-01-31', 'NOTICE_BY']);

  // Rent increase checker: 7 weeks' notice.
  await page.getByLabel('Date of the notice').fill('2027-07-01');
  await page.getByLabel('New rent starts').fill('2027-08-19');
  await page.getByRole('button', { name: 'Check the dates' }).click();
  const check = page.getByTestId('rent-check-result');
  await expect(check).toContainText('This notice may not follow the rules');
  await expect(check).toContainText('less than 2 months after the notice');
});
