import { test, expect } from '@playwright/test';

test('API: GET /api/health returns ok', async ({ request }) => {
  const res = await request.get('/api/health');
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});

test('API: unknown /api route returns a JSON 404', async ({ request }) => {
  const res = await request.get('/api/does-not-exist');
  expect(res.status()).toBe(404);
  expect(await res.json()).toEqual({ error: 'Not found' });
});

test('UI: home page shows "API ok"', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'LeaseSync' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('API ok');
});
