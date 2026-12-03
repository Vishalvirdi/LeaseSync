# LeaseSync: security review and launch checklist (Stage 12)

Reviewed 3 December 2026 against the build plan's security table: 13 rules plus two habits. Each row lists where the code is and the test that proves it. Tests are in `tests/` and run in CI on every pull request and push to `main`.

## The security table

| # | Area | Rule | Code | Tests |
|---|---|---|---|---|
| 1 | Secrets | `.env` is gitignored; only `.env.example` is committed. Production secrets live in Render and GitHub secrets. | `.gitignore`, `.env.example`, `docs/DEPLOY.md` | Checked by hand on 3 Dec 2026: no `.env`, key or password has ever been in the git history. The repo is public. |
| 2 | Passwords | argon2 hashes, 10+ characters (plus lower, upper, number, special), never logged. Login always runs argon2, even for an unknown email, so timing doesn't reveal accounts. | `routes/auth.js` (`strongPassword`, `dummyHash`) | `auth.spec.js`: sign-up password rules, login and logout. The export (PDF and JSON) never contains a hash: `privacy.spec.js`. |
| 3 | Sessions | httpOnly, `sameSite: 'lax'`, `secure` in production (with `trust proxy`). A new session on login, destroyed on logout. Deleting an account deletes all its sessions. | `app.js` (session), `routes/auth.js` (`startSession`), `routes/account.js` | `health.spec.js`: the cookie is HttpOnly and SameSite=Lax, and logout ends it. `privacy.spec.js`: a second device is logged out by Delete account. |
| 4 | Brute force | express-rate-limit on login (per IP, and per IP+email), register, uploads, AI reading, Ask, invites, account actions and the tick. | `middleware/security.js`, `routes/cron.js` | `auth.spec.js`: the sixth wrong password gets 429. `ask.spec.js`: the 21st question gets 429. |
| 5 | Data access | Every query filters by the household from the session. Membership is re-checked on **every** request, so a removed flatmate loses access at once. Another household's tenancy returns 404. | `middleware/requireAuth.js`, `middleware/loadTenancy.js`, every route | `auth.spec.js`, `calendar.spec.js`, `documents.spec.js` and `ask.spec.js`: another household gets 404. `flatmates.spec.js`: a removed member gets 404. |
| 6 | Input | Zod on every body, query and route parameter; unknown fields refused (`.strict()`). | `lib/validate.js`, every route | `auth.spec.js`: bad input is rejected. Plus 400 checks in every API spec. |
| 7 | Cross-site requests | JSON only (plus the one upload route), and an Origin check on every change request. The tick uses a secret header instead, compared in constant time. | `middleware/security.js` (`sameOriginJsonOnly`), `routes/cron.js` | `auth.spec.js`: requests from another site are blocked. `documents.spec.js`: uploads still need the Origin. `letters.spec.js`: the tick needs its secret. |
| 8 | Headers and errors | helmet on, `x-powered-by` off, and no stack traces: the error handler logs the error type only and sends a short message. | `app.js` | `health.spec.js`: helmet headers, and no stack trace in errors. `tests/live/smoke.spec.js`: HTTPS, HSTS and CSP on the live site. |
| 9 | Data minimisation | A nickname and postcode, never a full address. Bank details, names, contacts, postcodes and addresses are redacted before saving. The sender of a forwarded email isn't stored. | `lib/redact.js`, `lib/email.js`, `prisma/schema.prisma` | `documents.spec.js`: `[BANK]`, never the digits. `redact.spec.js`. `letters.spec.js`: emailed letters are redacted. |
| 10 | ICS links | Only a SHA-256 hash of the token is stored; a new link kills the old one. Invite links work the same way, and are single use for 7 days. | `routes/calendar.js`, `routes/ics.js`, `routes/household.js` | `calendar.spec.js`: an old link returns 404 and there's no personal data. `flatmates.spec.js`: used gets 410, expired gets 410, cancelled gets 404, and only the hash is stored. |
| 11 | Uploads | 10 MB and 60 pages max; PDF, JPEG and PNG checked by their first bytes; memory only, never written to disk. | `routes/documents.js`, `lib/files.js` | `documents.spec.js`: a 61-page PDF, a renamed .exe, files over 10 MB and broken PDFs are all refused. |
| 12 | AI | Hidden text stripped and personal details redacted. The text is sent as data inside tags, never as instructions, with no tools. Answers are Zod-checked, every quote must be on its page, and nothing is used until the user confirms it. Questions aren't stored. | `ai/gemini.js` (the only Gemini caller), `lib/quotes.js`, `routes/terms.js`, `routes/ask.js` | `ai.spec.js`, `terms.spec.js` and `ask.spec.js`: invented quotes dropped, tags can't be closed, odd answers refused. `npm run try-ai` for hostile agreements against real Gemini. |
| 13 | Retention | Letter text is deleted after 30 days. Agreement text is kept while the tenancy is active and deleted 90 days after it's marked ended. "Delete account" deletes everything. | `routes/cron.js` (steps 3 and 3b), `routes/tenancies.js` (`/status`), `routes/account.js` | `privacy.spec.js`: Delete account leaves zero rows in 12 tables, and an ended tenancy's text goes after 90 days. |
| + | Dependabot | Alerts on in GitHub; weekly version updates for npm and GitHub Actions. | `.github/dependabot.yml` | Check: GitHub → Security → Dependabot alerts. |
| + | npm audit | `npm run audit` in CI fails on high or critical advisories. | `scripts/audit.mjs`, `.github/workflows/ci.yml` | One documented exception: `GHSA-7589-6fvf-x4pw` (`effect`, Prisma CLI only). |

## Launch checklist

- [x] Every row above has code and, where possible, a test.
- [x] CI: Playwright and `npm audit` run on every pull request and push to `main`; deploy only after they pass.
- [ ] Dependabot alerts on (GitHub → Settings → Code security). Version updates are configured in `.github/dependabot.yml`.
- [x] The not-legal-advice disclaimer with a Shelter link is on every page that shows terms, dates, flags or answers: Home, Calendar, Documents, Review, Clause checks, Ask, Settings, the privacy page, and every reminder email.
- [x] Every rule shows "Rules: England, from 1 May 2026" and its source link (`rules/sources.js`).
- [x] Privacy page at `/privacy`, linked from sign-up, log in and Settings.
- [x] "Delete account" deletes everything, proven by `privacy.spec.js`.
- [x] README: the diagram, setup steps and "What I'd add next".
- [ ] README: a 60-second demo GIF (`docs/demo.gif`), recorded on the live site with a made-up agreement.
- [ ] The live site works end to end: sign up, upload, review, calendar, Ask, a forwarded letter, a reminder email, invite a flatmate, delete the account.
- [ ] **Before any real agreement:** move to a paid Gemini tier where prompts aren't used for training, and read the [ICO's UK GDPR guidance](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/). Until then, use made-up agreements only.

## Known limits (accepted for v1)

- Rate limits are kept in memory, so they reset when the server restarts. That's fine for one free instance.
- Terms and flags keep their short quotes after the document text is deleted. They go when the tenancy or account is deleted.
- An owner deleting their account deletes the household; flatmates in it lose access (the Settings warning says so).
