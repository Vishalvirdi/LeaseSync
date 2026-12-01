// Stage 5: upload the agreement and read it page by page.
import { test, expect } from '@playwright/test';
import { apiClient, registeredClient, newEmail, PASSWORD, FLAT } from './helpers.js';
import { makeAgreement, makePdf } from './fixtures/pdf.js';
import { BASE_URL } from '../playwright.config.js';

async function withTenancy() {
  const { api, email } = await registeredClient(); // account name: Sam Taylor
  const res = await api.post('/api/tenancies', { data: FLAT });
  expect(res.status()).toBe(201);
  const { tenancy } = await res.json();
  return { api, email, tenancy, url: `/api/tenancies/${tenancy.id}/documents` };
}

const pdfFile = (buffer, name = 'agreement.pdf') => ({ name, mimeType: 'application/pdf', buffer });

test('API: a made-up 12-page PDF is stored as 12 pages of text', async () => {
  const { api, url } = await withTenancy();
  const res = await api.post(url, { multipart: { kind: 'AGREEMENT', files: pdfFile(makeAgreement(12)) } });
  expect(res.status()).toBe(201);
  const { documents: [document] } = await res.json();
  expect(document).toMatchObject({ kind: 'AGREEMENT', status: 'NEW', pageCount: 12, name: 'agreement.pdf' });

  const one = await (await api.get(`${url}/${document.id}`)).json();
  expect(one.pages).toHaveLength(12);
  expect(one.pages.map((p) => p.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  expect(one.pages[1].text).toContain('page 2 of 12');

  const list = await (await api.get(url)).json();
  expect(list.documents).toHaveLength(1);
});

test('API: bank details are saved as [BANK], never the digits; names and contacts are hidden', async () => {
  const { api, email, url } = await withTenancy();
  const res = await api.post(url, {
    multipart: { kind: 'AGREEMENT', names: 'Pat Morgan', files: pdfFile(makeAgreement(3), 'Sam Taylor lease.pdf') },
  });
  expect(res.status()).toBe(201);
  const { documents: [document] } = await res.json();
  expect(document.name).toBe('[TENANT_1] lease.pdf'); // the file name is redacted too

  const { pages } = await (await api.get(`${url}/${document.id}`)).json();
  const all = pages.map((p) => p.text).join('\n');
  expect(pages[2].text).toContain('sort code [BANK], account number [BANK]');
  expect(all).not.toContain('12-34-56');
  expect(all).not.toContain('12345678');
  // The account holder's own name, and the typed landlord name.
  expect(all).toContain('[TENANT_1] (the Tenant)');
  expect(all).toContain('[NAME_2] (the Landlord)');
  expect(all).not.toMatch(/Sam Taylor|Pat Morgan|Taylor|Morgan/);
  // Contacts and address.
  expect(all).not.toContain('pat.morgan@example.com');
  expect(all).not.toContain('07700 900123');
  expect(all).not.toContain('N5 1AA');
  expect(all).not.toContain('34 Example Road');
  expect(all).not.toContain(email);
  // What the agreement actually says is kept.
  expect(all).toContain('GBP 1,150 per calendar month');
});

test('API: several PDFs at once become separate documents', async () => {
  const { api, url } = await withTenancy();
  const form = new FormData();
  form.append('kind', 'LETTER');
  form.append('files', new Blob([makeAgreement(2)], { type: 'application/pdf' }), 'letter-one.pdf');
  form.append('files', new Blob([makeAgreement(5)], { type: 'application/pdf' }), 'letter-two.pdf');
  form.append('files', new Blob([makeAgreement(1)], { type: 'application/pdf' }), 'letter-three.pdf');
  const res = await api.post(url, { multipart: form });
  expect(res.status()).toBe(201);
  const { documents } = await res.json();
  expect(documents.map((d) => [d.name, d.pageCount, d.kind])).toEqual([
    ['letter-one.pdf', 2, 'LETTER'],
    ['letter-two.pdf', 5, 'LETTER'],
    ['letter-three.pdf', 1, 'LETTER'],
  ]);
  expect((await (await api.get(url)).json()).documents).toHaveLength(3);
});

test('API: if one PDF in a batch fails, none are saved and the bad file is named', async () => {
  const { api, url } = await withTenancy();
  const form = new FormData();
  form.append('files', new Blob([makeAgreement(3)], { type: 'application/pdf' }), 'good.pdf');
  form.append('files', new Blob([makeAgreement(61)], { type: 'application/pdf' }), 'too-long.pdf');
  const res = await api.post(url, { multipart: form });
  expect(res.status()).toBe(400);
  expect((await res.json()).error).toMatch(/^too-long\.pdf: .*61 pages/);
  expect((await (await api.get(url)).json()).documents).toHaveLength(0);

  const eleven = new FormData();
  for (let i = 0; i < 11; i++) {
    eleven.append('files', new Blob([makeAgreement(1)], { type: 'application/pdf' }), `doc${i}.pdf`);
  }
  const many = await api.post(url, { multipart: eleven });
  expect(many.status()).toBe(400);
  expect((await many.json()).error).toMatch(/at most 10 PDFs/);
});

test('API: a 61-page PDF gets 400', async () => {
  const { api, url } = await withTenancy();
  const res = await api.post(url, { multipart: { files: pdfFile(makeAgreement(61)) } });
  expect(res.status()).toBe(400);
  expect((await res.json()).error).toMatch(/61 pages.*limit is 60/);
  expect((await (await api.get(url)).json()).documents).toHaveLength(0);
});

test('API: a renamed .exe gets 400', async () => {
  const { api, url } = await withTenancy();
  const exe = Buffer.concat([Buffer.from('MZ\x90\x00\x03\x00\x00\x00', 'latin1'), Buffer.alloc(200, 1)]);
  const res = await api.post(url, { multipart: { files: pdfFile(exe, 'lease.pdf') } });
  expect(res.status()).toBe(400);
  expect((await res.json()).error).toMatch(/Only PDF, JPEG or PNG/);
});

test('API: files over 10 MB, broken PDFs, scans and mixed uploads are refused', async () => {
  const { api, url } = await withTenancy();

  const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(10 * 1024 * 1024 + 10, 0x20)]);
  expect((await api.post(url, { multipart: { files: pdfFile(big) } })).status()).toBe(413);

  const broken = Buffer.from('%PDF-1.4\nthis is not really a pdf\n%%EOF');
  const b = await api.post(url, { multipart: { files: pdfFile(broken) } });
  expect(b.status()).toBe(400);
  expect((await b.json()).error).toMatch(/couldn't open|couldn't read/i);

  const scan = makePdf([[''], ['']]); // pages with no text = a scan
  const s = await api.post(url, { multipart: { files: pdfFile(scan) } });
  expect(s.status()).toBe(422);
  expect((await s.json()).error).toMatch(/scan/);

  const form = new FormData();
  form.append('files', new Blob([makeAgreement(2)], { type: 'application/pdf' }), 'a.pdf');
  form.append('files', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])]), 'b.png');
  expect((await api.post(url, { multipart: form })).status()).toBe(400);

  expect((await api.post(url, { multipart: { kind: 'AGREEMENT' } })).status()).toBe(400); // no file
  expect((await (await api.get(url)).json()).documents).toHaveLength(0);
});

test('API: photos are checked, then explained (nothing stored until AI reading)', async () => {
  const { api, url } = await withTenancy();
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);

  const ok = new FormData();
  ok.append('files', new Blob([png], { type: 'image/png' }), 'p1.png');
  ok.append('files', new Blob([jpg], { type: 'image/jpeg' }), 'p2.jpg');
  const res = await api.post(url, { multipart: ok });
  expect(res.status()).toBe(422);
  expect((await res.json()).error).toMatch(/Photos of pages can be read once AI reading arrives/);

  const tooMany = new FormData();
  for (let i = 0; i < 21; i++) tooMany.append('files', new Blob([png], { type: 'image/png' }), `p${i}.png`);
  expect((await api.post(url, { multipart: tooMany })).status()).toBe(400);

  expect((await (await api.get(url)).json()).documents).toHaveLength(0);
});

test("API: another household can't upload, list, read or delete your documents", async () => {
  const alice = await withTenancy();
  const bob = await registeredClient();
  const up = await alice.api.post(alice.url, { multipart: { files: pdfFile(makeAgreement(2)) } });
  const { documents: [document] } = await up.json();

  expect((await bob.api.get(alice.url)).status()).toBe(404);
  expect((await bob.api.get(`${alice.url}/${document.id}`)).status()).toBe(404);
  expect((await bob.api.post(alice.url, { multipart: { files: pdfFile(makeAgreement(2)) } })).status()).toBe(404);
  expect((await bob.api.delete(`${alice.url}/${document.id}`, { data: {} })).status()).toBe(404);

  // Logged out.
  expect((await (await apiClient()).get(alice.url)).status()).toBe(401);

  // Alice deletes it; its pages go too.
  expect((await alice.api.delete(`${alice.url}/${document.id}`, { data: {} })).status()).toBe(204);
  expect((await alice.api.get(`${alice.url}/${document.id}`)).status()).toBe(404);
});

test('API: uploads still need this site as the Origin; other non-JSON posts are refused', async ({ playwright }) => {
  const { url } = await withTenancy();
  const evil = await playwright.request.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { origin: 'https://evil.example' },
  });
  expect((await evil.post(url, { multipart: { files: pdfFile(makeAgreement(1)) } })).status()).toBe(403);

  // A plain HTML-form post (not multipart, not JSON) is refused on any route.
  const { api } = await registeredClient();
  expect((await api.post(url, { form: { files: 'x' } })).status()).toBe(415);
  // Multipart is only allowed on the upload route.
  expect((await api.post('/api/tenancies', { multipart: { nickname: 'x' } })).status()).toBe(415);
});

test('UI: upload a made-up 12-page PDF and see 12 pages', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email address').fill(newEmail());
  await page.getByLabel('Full name').fill('Sam Taylor');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /not legal advice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Hi Sam' })).toBeVisible();
  const origin = new URL(page.url()).origin;
  expect((await page.request.post('/api/tenancies', { data: FLAT, headers: { origin } })).status()).toBe(201);

  await page.getByRole('link', { name: 'Documents' }).first().click();
  await expect(page.getByRole('heading', { name: 'Your tenancy documents' })).toBeVisible();

  await page.getByLabel('Choose files').setInputFiles(pdfFile(makeAgreement(12), 'made-up-agreement.pdf'));
  await expect(page.getByTestId('chosen-files')).toContainText('made-up-agreement.pdf');
  await page.getByLabel(/Other names to hide/).fill('Pat Morgan');
  await page.getByRole('button', { name: 'Upload and read' }).click();
  await expect(page.getByRole('status')).toHaveText('Uploaded: 12 pages read.');

  // The list and the page viewer.
  await expect(page.getByText('Agreement · 12 pages')).toBeVisible();
  await expect(page.getByTestId('page-counter')).toHaveText('Page 1 of 12');
  await expect(page.getByTestId('page-text')).toContainText('[NAME_2] (the Landlord)');
  await page.getByRole('button', { name: 'Next page' }).click();
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByTestId('page-counter')).toHaveText('Page 3 of 12');
  await expect(page.getByTestId('page-text')).toContainText('sort code [BANK]');

  // Clicking the title opens and closes the pages, like "View pages".
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('page-counter')).toHaveCount(0);
  await page.getByRole('button', { name: 'made-up-agreement.pdf', exact: true }).click();
  await expect(page.getByTestId('page-counter')).toHaveText('Page 1 of 12');

  // Choosing files twice ADDS to the list (it used to replace it).
  await page.getByLabel('Choose files').setInputFiles(pdfFile(makeAgreement(2), 'letter-a.pdf'));
  await page.getByLabel('Choose files').setInputFiles(pdfFile(makeAgreement(3), 'letter-b.pdf'));
  await page.getByLabel('Choose files').setInputFiles(pdfFile(makeAgreement(1), 'oops.pdf'));
  const chosen = page.getByTestId('chosen-files');
  await expect(chosen.getByRole('listitem')).toHaveCount(3);
  // Remove one before uploading.
  await page.getByRole('button', { name: 'Remove oops.pdf' }).click();
  await expect(chosen.getByRole('listitem')).toHaveCount(2);
  await expect(chosen).toContainText('letter-a.pdf');
  await expect(chosen).toContainText('letter-b.pdf');
  await page.getByRole('button', { name: 'Upload and read' }).click();
  await expect(page.getByRole('status')).toHaveText('Uploaded 2 documents: 5 pages read.');
  await expect(page.getByRole('button', { name: 'letter-a.pdf', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'letter-b.pdf', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'oops.pdf', exact: true })).toHaveCount(0);

  // Deleting asks first in a centred dialog. Cancel and Esc keep the document.
  await page.getByRole('button', { name: 'Delete letter-a.pdf' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete this document?' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('letter-a.pdf');
  await expect(dialog).toContainText('2 pages');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Delete letter-a.pdf' }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'letter-a.pdf', exact: true })).toBeVisible();
  // Confirm deletes it.
  await page.getByRole('button', { name: 'Delete letter-a.pdf' }).click();
  await dialog.getByRole('button', { name: 'Delete document' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Deleted letter-a.pdf')).toBeVisible();
  await expect(page.getByRole('button', { name: 'letter-a.pdf', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'letter-b.pdf', exact: true })).toBeVisible();

  // A renamed .exe shows a clear error.
  await page.getByLabel('Choose files').setInputFiles({ name: 'lease.pdf', mimeType: 'application/pdf', buffer: Buffer.from('MZ fake exe') });
  await page.getByRole('button', { name: 'Upload and read' }).click();
  await expect(page.getByRole('alert')).toContainText('Only PDF, JPEG or PNG');
});
