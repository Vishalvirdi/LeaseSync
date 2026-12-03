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

test('UI: logged-out visitors to Home are sent to Log in', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

// Stage 12: security table rows "Headers and errors" and "Sessions".
test('API: helmet headers are on, and errors never include a stack trace', async ({ request }) => {
  const res = await request.get('/api/health');
  expect(res.headers()['x-content-type-options']).toBe('nosniff');
  expect(res.headers()['content-security-policy']).toContain("default-src 'self'");
  expect(res.headers()['x-powered-by']).toBeUndefined();

  // Broken JSON reaches the error handler: a short message, nothing else.
  const bad = await request.post('/api/auth/login', {
    headers: { 'content-type': 'application/json', origin: new URL(res.url()).origin },
    data: '{"email": ',
  });
  expect(bad.status()).toBe(400);
  const text = await bad.text();
  expect(JSON.parse(text)).toEqual({ error: 'Bad request' });
  expect(text).not.toMatch(/at \w+ \(|node_modules|\.js:\d+/);
});

test('API: the session cookie is httpOnly and SameSite=Lax, and logout ends it', async ({ request }) => {
  const origin = new URL((await request.get('/api/health')).url()).origin;
  const res = await request.post('/api/auth/register', {
    headers: { origin },
    data: { name: 'Sam Taylor', email: `tester-${Date.now()}-c@example.test`, password: 'Correct-Horse-42!' },
  });
  expect(res.status()).toBe(201);
  const cookie = res.headers()['set-cookie'];
  expect(cookie).toMatch(/^sid=/);
  expect(cookie).toMatch(/HttpOnly/i);
  expect(cookie).toMatch(/SameSite=Lax/i);
  expect((await request.post('/api/auth/logout', { headers: { origin }, data: {} })).status()).toBe(204);
  expect((await request.get('/api/auth/me')).status()).toBe(401);
});
