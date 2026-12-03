// Several tenancies: tiles, add, edit, delete, and choosing which one shows.
import { test, expect } from '@playwright/test';
import { registeredClient, newEmail, PASSWORD, FLAT } from './helpers.js';
import { makeAgreement } from './fixtures/pdf.js';

test('API: delete a tenancy removes its key dates and documents; others can\'t delete it', async () => {
  const alice = await registeredClient();
  const bob = await registeredClient();
  const { tenancy } = await (await alice.api.post('/api/tenancies', { data: FLAT })).json();
  const keep = (await (await alice.api.post('/api/tenancies', { data: { ...FLAT, nickname: 'Room 5' } })).json()).tenancy;

  await alice.api.post(`/api/tenancies/${tenancy.id}/key-dates`, {
    data: { kind: 'INSPECTION', date: '2026-12-08', title: 'Inspection' },
  });
  const up = await alice.api.post(`/api/tenancies/${tenancy.id}/documents`, {
    multipart: { files: { name: 'a.pdf', mimeType: 'application/pdf', buffer: makeAgreement(2) } },
  });
  const docId = (await up.json()).documents[0].id;

  expect((await bob.api.delete(`/api/tenancies/${tenancy.id}`, { data: {} })).status()).toBe(404);
  expect((await alice.api.delete(`/api/tenancies/${tenancy.id}`, { data: {} })).status()).toBe(204);
  expect((await alice.api.delete(`/api/tenancies/${tenancy.id}`, { data: {} })).status()).toBe(404);

  // Gone, with everything under it; the other tenancy is untouched.
  expect((await alice.api.get(`/api/tenancies/${tenancy.id}`)).status()).toBe(404);
  expect((await alice.api.get(`/api/tenancies/${tenancy.id}/documents/${docId}`)).status()).toBe(404);
  const { tenancies } = await (await alice.api.get('/api/tenancies')).json();
  expect(tenancies.map((t) => t.id)).toEqual([keep.id]);
});

test('API: Home can show a chosen tenancy, but only your own', async () => {
  const alice = await registeredClient();
  const bob = await registeredClient();
  await alice.api.post('/api/tenancies', { data: FLAT });
  const room = (await (await alice.api.post('/api/tenancies', {
    data: { ...FLAT, nickname: 'Room 5', rentPence: 65000, rentDueDay: 15 },
  })).json()).tenancy;

  const first = await (await alice.api.get('/api/dashboard')).json();
  expect(first.tenancy.nickname).toBe('Flat 2'); // default: the first one
  const chosen = await (await alice.api.get(`/api/dashboard?tenancyId=${room.id}`)).json();
  expect(chosen.tenancy.nickname).toBe('Room 5');
  expect(chosen.upcoming[0].amountPence).toBe(65000);

  expect((await bob.api.get(`/api/dashboard?tenancyId=${room.id}`)).status()).toBe(404);
});

test('UI: add several tenancies as tiles, edit one, delete one, switch between them', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email address').fill(newEmail());
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();

  // First tenancy: the form is open straight away.
  await page.getByRole('link', { name: 'My tenancies' }).click();
  await addTenancy(page, { nickname: 'Flat 2', postcode: 'M1 1AE', rent: '1150', day: '1' });
  await expect(page.getByRole('article')).toHaveCount(1);

  // Second tenancy: "Add a tenancy", and it appears AFTER the first.
  await page.getByRole('button', { name: 'Add a tenancy' }).click();
  await addTenancy(page, { nickname: 'Room 5', postcode: 'LS1 4AP', rent: '650', day: '15' });
  const tiles = page.getByRole('article');
  await expect(tiles).toHaveCount(2);
  await expect(tiles.nth(0)).toHaveAccessibleName('Flat 2');
  await expect(tiles.nth(1)).toHaveAccessibleName('Room 5');
  await expect(tiles.nth(1)).toContainText('£650');

  // Edit the second one.
  await page.getByRole('button', { name: 'Edit Room 5' }).click();
  await page.getByLabel('Nickname').fill('Room 6');
  await page.getByLabel('Rent (£)').fill('700');
  await page.getByRole('button', { name: 'Save tenancy' }).click();
  await expect(page.getByRole('status')).toHaveText('Saved');
  await expect(page.getByRole('article', { name: 'Room 6' })).toContainText('£700');

  // The sidebar switcher chooses what Home shows.
  await page.getByLabel('Current tenancy').selectOption({ label: 'Room 6 · LS1 4AP' });
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page.getByText('Here\'s what\'s coming up for Room 6.')).toBeVisible();
  await page.getByLabel('Current tenancy').selectOption({ label: 'Flat 2 · M1 1AE' });
  await expect(page.getByText('Here\'s what\'s coming up for Flat 2.')).toBeVisible();

  // Delete one: a centred dialog asks first.
  await page.getByRole('link', { name: 'My tenancies' }).click();
  await page.getByRole('button', { name: 'Delete Flat 2' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete this tenancy?' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Flat 2');
  await dialog.getByRole('button', { name: 'Delete tenancy' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status')).toHaveText('Deleted Flat 2');
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(page.getByRole('article', { name: 'Room 6' })).toBeVisible();
});

async function addTenancy(page, { nickname, postcode, rent, day }) {
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Postcode').fill(postcode);
  await page.getByLabel('Start date').fill('2026-06-01');
  await page.getByLabel('Rent (£)').fill(rent);
  await page.getByLabel('Due on (day of month)').fill(day);
  await page.getByRole('button', { name: 'Save tenancy' }).click();
  await expect(page.getByRole('status')).toHaveText('Saved');
}

test('UI: saving a tenancy shows a loader, then the saved tile', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email address').fill(newEmail());
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();
  await page.getByRole('link', { name: 'My tenancies' }).click();

  // Slow the save down on purpose, like the free plan waking up.
  await page.route('**/api/tenancies', async (route) => {
    if (route.request().method() === 'POST') await new Promise((r) => setTimeout(r, 1000));
    await route.continue();
  });
  await page.getByLabel('Nickname').fill('Flat 2');
  await page.getByLabel('Postcode').fill('M1 1AE');
  await page.getByLabel('Start date').fill('2026-06-01');
  await page.getByLabel('Rent (£)').fill('1150');
  await page.getByLabel('Due on (day of month)').fill('1');
  await page.getByRole('button', { name: 'Save tenancy' }).click();

  await expect(page.getByText('Saving your tenancy')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  await expect(page.getByRole('status')).toHaveText('Saved');
  await expect(page.getByRole('article', { name: 'Flat 2' })).toBeVisible();
  await expect(page.getByText('Saving your tenancy')).toHaveCount(0);
});
