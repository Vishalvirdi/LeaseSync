// Stage 11: shared tenancy for joint tenants. Each person is their own API
// client or browser context (own cookies). All people and flats are made up.
import { test, expect } from '@playwright/test';
import { apiClient, registeredClient, newEmail, PASSWORD, FLAT } from './helpers.js';

const tokenOf = (url) => url.split('/join/')[1];

// An owner with a tenancy, and a fresh invite link.
async function ownerWithInvite() {
  const owner = await registeredClient(); // Sam Taylor
  const { tenancy } = await (await owner.api.post('/api/tenancies', { data: FLAT })).json();
  const res = await owner.api.post('/api/household/invites', { data: {} });
  expect(res.status()).toBe(201);
  const { invite, url } = await res.json();
  return { owner, tenancy, invite, url, token: tokenOf(url) };
}

async function registeredAs(name) {
  const api = await apiClient();
  const email = newEmail();
  await api.post('/api/auth/register', { data: { name, email, password: PASSWORD } });
  return { api, email };
}

test('API: the invitee joins and sees the tenancy, terms, dates and Ask', async () => {
  const { tenancy, url, token } = await ownerWithInvite();
  expect(url).toMatch(/\/join\/[A-Za-z0-9_-]{43}$/);

  const alex = await registeredAs('Alex Morgan');
  // Before joining: Alex can't see Sam's tenancy.
  expect((await alex.api.get(`/api/tenancies/${tenancy.id}`)).status()).toBe(404);

  // Anyone with the link sees whose household it is.
  const anon = await apiClient();
  expect(await (await anon.get(`/api/invites/${token}`)).json()).toMatchObject({ household: "Sam's household" });
  // Joining needs a login.
  expect((await anon.post(`/api/invites/${token}/accept`, { data: {} })).status()).toBe(401);

  const joined = await alex.api.post(`/api/invites/${token}/accept`, { data: {} });
  expect(joined.status()).toBe(200);
  expect((await (await alex.api.get('/api/auth/me')).json()).user.role).toBe('MEMBER');

  expect((await alex.api.get(`/api/tenancies/${tenancy.id}`)).status()).toBe(200);
  const list = await (await alex.api.get('/api/tenancies')).json();
  expect(list.tenancies.map((t) => t.id)).toEqual([tenancy.id]);
  expect((await alex.api.get(`/api/tenancies/${tenancy.id}/calendar?from=2027-01-01&to=2027-01-31`)).status()).toBe(200);
  expect((await alex.api.get(`/api/tenancies/${tenancy.id}/checks`)).status()).toBe(200);
  expect((await alex.api.get(`/api/tenancies/${tenancy.id}/ask`)).status()).toBe(200);

  // The household lists both people; the link can't be used again.
  const household = await (await alex.api.get('/api/household')).json();
  expect(household.members.map((m) => [m.name, m.role])).toEqual([['Sam Taylor', 'OWNER'], ['Alex Morgan', 'MEMBER']]);
  expect(household.invites).toEqual([]); // members don't see invites
  expect(household.households).toHaveLength(2); // their own and Sam's
  const third = await registeredAs('Jo Patel');
  expect((await third.api.post(`/api/invites/${token}/accept`, { data: {} })).status()).toBe(410);
});

test('API: a removed member gets 404', async () => {
  const { owner, tenancy, token } = await ownerWithInvite();
  const alex = await registeredAs('Alex Morgan');
  await alex.api.post(`/api/invites/${token}/accept`, { data: {} });
  expect((await alex.api.get(`/api/tenancies/${tenancy.id}`)).status()).toBe(200);

  const { members } = await (await owner.api.get('/api/household')).json();
  const alexId = members.find((m) => m.name === 'Alex Morgan').id;
  expect((await owner.api.delete(`/api/household/members/${alexId}`, { data: {} })).status()).toBe(204);

  // Same session, access gone at once; Alex is back in their own household.
  expect((await alex.api.get(`/api/tenancies/${tenancy.id}`)).status()).toBe(404);
  expect((await alex.api.get(`/api/tenancies/${tenancy.id}/calendar?from=2027-01-01&to=2027-01-31`)).status()).toBe(404);
  expect((await (await alex.api.get('/api/tenancies')).json()).tenancies).toEqual([]);
  expect((await (await alex.api.get('/api/auth/me')).json()).user.role).toBe('OWNER');
});

test("API: a member can't invite, remove anyone or delete the tenancy", async () => {
  const { owner, tenancy, token } = await ownerWithInvite();
  const alex = await registeredAs('Alex Morgan');
  await alex.api.post(`/api/invites/${token}/accept`, { data: {} });

  const { members } = await (await owner.api.get('/api/household')).json();
  const samId = members.find((m) => m.role === 'OWNER').id;
  expect((await alex.api.delete(`/api/household/members/${samId}`, { data: {} })).status()).toBe(403);
  expect((await alex.api.post('/api/household/invites', { data: {} })).status()).toBe(403);
  expect((await alex.api.delete(`/api/tenancies/${tenancy.id}`, { data: {} })).status()).toBe(403);
  expect((await owner.api.get(`/api/tenancies/${tenancy.id}`)).status()).toBe(200);

  // The owner can't remove themselves; the member can leave.
  expect((await owner.api.delete(`/api/household/members/${samId}`, { data: {} })).status()).toBe(400);
  expect((await alex.api.post('/api/household/leave', { data: {} })).status()).toBe(204);
  expect((await alex.api.get(`/api/tenancies/${tenancy.id}`)).status()).toBe(404);
});

test('API: an expired invite gets 410; unknown or cancelled links get 404', async () => {
  const { owner, invite, token } = await ownerWithInvite();
  const alex = await registeredAs('Alex Morgan');

  await owner.api.post('/api/test/expire-invite', { data: { inviteId: invite.id } });
  expect((await alex.api.get(`/api/invites/${token}`)).status()).toBe(410);
  expect((await alex.api.post(`/api/invites/${token}/accept`, { data: {} })).status()).toBe(410);

  expect((await alex.api.get(`/api/invites/${'a'.repeat(43)}`)).status()).toBe(404);
  expect((await alex.api.get('/api/invites/too-short')).status()).toBe(400);

  const second = await (await owner.api.post('/api/household/invites', { data: {} })).json();
  expect((await owner.api.delete(`/api/household/invites/${second.invite.id}`, { data: {} })).status()).toBe(204);
  expect((await alex.api.get(`/api/invites/${tokenOf(second.url)}`)).status()).toBe(404);

  // Only the hash is stored: the owner's household lists the invite, never the link.
  const fresh = await (await owner.api.post('/api/household/invites', { data: {} })).json();
  const listed = JSON.stringify(await (await owner.api.get('/api/household')).json());
  expect(listed).not.toContain(tokenOf(fresh.url));
});

test('UI: Sam invites Alex, who signs up from the link and sees the flat; Sam removes Alex', async ({ browser }) => {
  // Sam (owner), in one browser context.
  const samCtx = await browser.newContext();
  const sam = await samCtx.newPage();
  await sam.goto('/register');
  await sam.getByLabel('Full name').fill('Sam Taylor');
  await sam.getByLabel('Email address').fill(newEmail());
  await sam.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await sam.getByRole('checkbox', { name: /not legal advice/ }).check();
  await sam.getByRole('button', { name: 'Create account' }).click();
  await expect(sam.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();
  const origin = new URL(sam.url()).origin;
  await sam.request.post('/api/tenancies', { data: { ...FLAT, nickname: 'Shared Flat' }, headers: { origin } });

  await sam.getByRole('link', { name: 'Settings' }).first().click();
  await sam.getByRole('button', { name: 'Invite a flatmate' }).click();
  const link = await sam.getByTestId('invite-url').textContent();
  expect(link).toMatch(/\/join\/[A-Za-z0-9_-]{43}$/);

  // Alex, in a second browser context, opens the link logged out.
  const alexCtx = await browser.newContext();
  const alex = await alexCtx.newPage();
  await alex.goto(new URL(link).pathname);
  await expect(alex.getByTestId('invite-household')).toHaveText("Sam's household");
  await alex.getByRole('link', { name: 'Create an account' }).click();
  await alex.getByLabel('Full name').fill('Alex Morgan');
  await alex.getByLabel('Email address').fill(newEmail());
  await alex.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await alex.getByRole('checkbox', { name: /not legal advice/ }).check();
  await alex.getByRole('button', { name: 'Create account' }).click();
  // Back on the invite, now logged in.
  await alex.getByRole('button', { name: 'Join household' }).click();
  await expect(alex.getByRole('heading', { name: 'Hi Alex' })).toBeVisible();
  await alex.getByRole('link', { name: 'My tenancies' }).first().click();
  await expect(alex.getByRole('article', { name: 'Shared Flat' })).toBeVisible();
  await expect(alex.getByRole('button', { name: 'Delete Shared Flat' })).toHaveCount(0); // members can't delete

  // Sam sees Alex as a member, and removes them.
  await sam.reload();
  const members = sam.getByRole('list', { name: 'Members' });
  await expect(members).toContainText('Alex Morgan');
  await sam.getByRole('button', { name: 'Remove Alex Morgan' }).click();
  await sam.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(members).not.toContainText('Alex Morgan');

  await alex.reload();
  await expect(alex.getByRole('article', { name: 'Shared Flat' })).toHaveCount(0);

  await samCtx.close();
  await alexCtx.close();
});
