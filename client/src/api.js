// All calls to our own server go through here.
// The session cookie is sent automatically because it's the same site.

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error || `Request failed (${status})`);
    this.status = status;
    this.fields = body?.fields || {};
  }
}

async function request(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export const getHealth = () => request('GET', '/api/health');

export const register = ({ name, email, password, postcode }) =>
  request('POST', '/api/auth/register', { name, email, password, postcode });
export const login = (email, password) =>
  request('POST', '/api/auth/login', { email, password });
export const logout = () => request('POST', '/api/auth/logout', {});
export const getMe = () => request('GET', '/api/auth/me');

export const getDashboard = (tenancyId) =>
  request('GET', tenancyId ? `/api/dashboard?tenancyId=${encodeURIComponent(tenancyId)}` : '/api/dashboard');

export const getCalendar = (tenancyId, from, to) =>
  request('GET', `/api/tenancies/${tenancyId}/calendar?from=${from}&to=${to}`);
export const addKeyDate = (tenancyId, keyDate) =>
  request('POST', `/api/tenancies/${tenancyId}/key-dates`, keyDate);
export const deleteKeyDate = (tenancyId, keyDateId) =>
  request('DELETE', `/api/tenancies/${tenancyId}/key-dates/${keyDateId}`, {}); // {} = JSON, required
export const listDocuments = (tenancyId) => request('GET', `/api/tenancies/${tenancyId}/documents`);
export const getDocument = (tenancyId, documentId) =>
  request('GET', `/api/tenancies/${tenancyId}/documents/${documentId}`);
export const deleteDocument = (tenancyId, documentId) =>
  request('DELETE', `/api/tenancies/${tenancyId}/documents/${documentId}`, {});

// Stage 7: rule results, the move-out planner and the rent increase checker.
export const getChecks = (tenancyId) => request('GET', `/api/tenancies/${tenancyId}/checks`);
export const getMoveOut = (tenancyId, leaveOn) =>
  request('GET', `/api/tenancies/${tenancyId}/move-out?leaveOn=${encodeURIComponent(leaveOn)}`);
export const checkRentIncrease = (tenancyId, body) =>
  request('POST', `/api/tenancies/${tenancyId}/rent-increase-check`, body);

// Stage 6: key terms read by the AI, and the review actions.
const docBase = (tenancyId, documentId) => `/api/tenancies/${tenancyId}/documents/${documentId}`;
export const getTerms = (tenancyId, documentId) => request('GET', `${docBase(tenancyId, documentId)}/terms`);
export const extractDocumentTerms = (tenancyId, documentId) =>
  request('POST', `${docBase(tenancyId, documentId)}/extract`, {});
export const confirmTerm = (tenancyId, documentId, termId, value) =>
  request('POST', `${docBase(tenancyId, documentId)}/terms/${termId}/confirm`, value === undefined ? {} : { value });
export const skipTerm = (tenancyId, documentId, termId) =>
  request('POST', `${docBase(tenancyId, documentId)}/terms/${termId}/skip`, {});

// The one request that sends files, not JSON. The browser sets the
// multipart Content-Type (with its boundary) itself.
export async function uploadDocument(tenancyId, { files, kind, names }) {
  const form = new FormData();
  form.append('kind', kind);
  if (names) form.append('names', names);
  for (const f of files) form.append('files', f);
  const res = await fetch(`/api/tenancies/${tenancyId}/documents`, { method: 'POST', body: form });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export const createFeedLink = (tenancyId) =>
  request('POST', `/api/tenancies/${tenancyId}/feed-link`, {});

export const listTenancies = () => request('GET', '/api/tenancies');
export const createTenancy = (t) => request('POST', '/api/tenancies', t);
export const updateTenancy = (id, t) => request('PUT', `/api/tenancies/${id}`, t);
export const deleteTenancy = (id) => request('DELETE', `/api/tenancies/${id}`, {}); // {} = JSON, required

// Stage 9: the tenancy's private address for forwarding letters.
export const getInbox = (tenancyId) => request('GET', `/api/tenancies/${tenancyId}/inbox`);
export const newInboxAddress = (tenancyId) => request('POST', `/api/tenancies/${tenancyId}/inbox/new`, {});

// Stage 8: ask a question about an agreement (20 a day; nothing is stored).
export const getAskInfo = (tenancyId) => request('GET', `/api/tenancies/${tenancyId}/ask`);
export const askQuestion = (tenancyId, question, documentId) =>
  request('POST', `/api/tenancies/${tenancyId}/ask`, documentId ? { question, documentId } : { question });

// Stage 10: settings (reminder emails).
export const getSettings = () => request('GET', '/api/settings');
export const saveReminders = (reminders) => request('PUT', '/api/settings/reminders', reminders);

// Stage 11: flatmates (shared household) and invite links.
export const getHousehold = () => request('GET', '/api/household');
export const createInvite = () => request('POST', '/api/household/invites', {});
export const cancelInvite = (id) => request('DELETE', `/api/household/invites/${id}`, {});
export const removeMember = (userId) => request('DELETE', `/api/household/members/${userId}`, {});
export const leaveHousehold = () => request('POST', '/api/household/leave', {});
export const switchHousehold = (householdId) => request('POST', '/api/household/switch', { householdId });
export const getInvite = (token) => request('GET', `/api/invites/${token}`);
export const acceptInvite = (token) => request('POST', `/api/invites/${token}/accept`, {});

// Stage 12: tenancy ended or active, and the account (privacy).
export const setTenancyStatus = (id, status) => request('PUT', `/api/tenancies/${id}/status`, { status });
export const deleteAccount = (password) => request('DELETE', '/api/account', { password });
// Downloads "my data" as a file: 'pdf' (to read) or 'json' (machine-readable).
// A plain link can't be used, because the export needs the session check
// and errors should show in the page.
export async function downloadMyData(format = 'pdf') {
  const res = await fetch(format === 'pdf' ? '/api/account/export.pdf' : '/api/account/export');
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), {
    href: url,
    download: `leasesync-data-${new Date().toISOString().slice(0, 10)}.${format}`,
  });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
