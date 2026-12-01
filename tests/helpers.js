import { request } from '@playwright/test';
import { BASE_URL } from '../playwright.config.js';

// A unique made-up email for each test, so tests never clash.
export function newEmail() {
  return `tester-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
}

// Meets the sign-up rules: 10+ chars, lower, upper, number, special.
export const PASSWORD = 'Correct-Horse-42!';

export const FLAT = {
  nickname: 'Flat 2',
  postcode: 'm11ae',
  startDate: '2026-06-01',
  rentPence: 115000,
  rentFrequency: 'MONTHLY',
  rentDueDay: 1,
  depositPence: 132600,
  depositScheme: 'DPS',
};

// An API client with its own cookie jar, i.e. its own logged-in person.
// It sends the Origin header a browser would send.
export async function apiClient() {
  return request.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { origin: BASE_URL },
  });
}

// A new API client that has registered (and so is logged in).
export async function registeredClient() {
  const api = await apiClient();
  const email = newEmail();
  const res = await api.post('/api/auth/register', {
    data: { name: 'Sam Taylor', email, password: PASSWORD },
  });
  if (res.status() !== 201) throw new Error(`register failed: ${res.status()}`);
  return { api, email };
}
