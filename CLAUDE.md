# LeaseSync — rules for Claude Code

- Plain JavaScript (ES modules). No TypeScript. No new library without asking me.
- Folders: client/ (React + Vite + Tailwind), server/ (Express + Prisma + Zod).
- Tests: Playwright only (tests/*.spec.js). Every feature gets a UI, API or logic test.
- Zod checks every request and every Gemini answer.
- Every query on user data filters by req.session.householdId.
- Only server/src/ai/gemini.js may call Gemini. AI_MODE=fake in tests.
- The AI only extracts and quotes. Date maths and rule checks are plain functions in server/src/rules/.
- Never present output as legal advice; show the disclaimer and link to Shelter.
- Never put secrets in code or the client. Never log agreement text, names, addresses or bank details.
- Made-up agreements and letters only. Never real ones.
- Do only the step I ask for, then stop and explain it simply.

The build plan (stages 0–12) is `../LeaseSync — Build Plan (JavaScript stack).docx`.

## Status (last updated 2026-11-30)

- **Stage 1 (setup):** done. Merged to `main` via PR #1.
- **Stage 2 (accounts, households, tenancies):** done, and the CodeRabbit review fixes are in (commit `c44306a`). 12/12 Playwright tests pass, and `docker build .` works. It's pushed to `origin/stage_2`, but there's **no PR yet**.
- **Stage 3 (Neon, Render, CI):** not started.
- **Branches:** `main` (Stage 1), `stage_1` (merged) and `stage_2` (current). The local `stage_4` branch is a leftover that only has the first commit, so it can be deleted.

## Architecture

- **Root:** npm workspaces (`client`, `server`).
  - `npm run build`: generates the Prisma client, then builds React.
  - `npm start`: runs the server.
  - `npm test`: runs Playwright.
- **Server, `server/src/`:**
  - `app.js` sets up helmet, JSON, and `/api/health`. For `/api` it adds the Origin and JSON-only check and express-session (stored in Postgres via connect-pg-simple). It mounts the routes, serves `client/dist`, and has an error handler that never sends stack traces.
  - `db.js` is the one Prisma client, using `@prisma/adapter-pg`.
  - `routes/auth.js` handles register, login, logout and me.
    - Passwords use argon2, and login starts a new session.
    - A duplicate email returns 409, including Prisma's P2002 error when two sign-ups race.
    - `me` also checks the user is still a member of the session's household.
  - `routes/tenancies.js` handles list, create, get and update. Every query, including the read-back after an update, is filtered by `req.householdId`.
  - `middleware/requireAuth.js` returns 401 if there's no session.
  - `middleware/security.js` has the Origin and JSON check and the login and register rate limits.
  - `lib/validate.js` is the Zod middleware: 400 with `fields` on bad input, cleaned data in `req.valid`.
- **Database, `server/prisma/`:**
  - `schema.prisma` has User, Household, Membership (OWNER/MEMBER), Tenancy and Session (the `session` table).
  - `seed.js` creates "Flat 2" for `demo@leasesync.test`. It never prints a password. Set `SEED_PASSWORD` in `server/.env` to be able to log in as the demo user.
  - The config is `server/prisma.config.js`, which loads `server/.env`.
- **Client, `client/src/`:**
  - `App.jsx` holds the router (`/`, `/register`, `/login`, `/tenancy`) and the header. If logout fails, the header shows an error and Try again, and the user stays logged in.
  - `auth.jsx` provides AuthProvider, RequireLogin and GuestOnly. Both guards wait for the first `getMe()` check, so a slow check can't undo a sign-in.
  - `api.js` handles every fetch and throws `ApiError`.
  - `pages/AuthForm.jsx` is the login and register page.
  - `pages/MyTenancy.jsx` loads with a state of `loading`, `ready` or `failed`, and offers retry on `failed`. The form only shows once it's ready, so a save never creates a duplicate tenancy. Fields lock while saving, and a deposit that isn't a number is rejected on the client.
  - `components/Field.jsx` is the shared form field.
- **Tests, `tests/`:**
  - `health.spec.js` and `auth.spec.js`.
  - `helpers.js` provides API clients that send an Origin header.
  - `global-setup.js` runs `prisma migrate deploy` and then empties all tables in `leasesync_test`. It refuses any database whose name doesn't end in `_test`.
  - Playwright builds the app and starts it on port **3100** with `NODE_ENV=test`.
- **Local database:** Docker Postgres 17 runs on **localhost:5433**, not 5432, because a separate Windows Postgres uses 5432. There are two databases: `leasesync` (dev) and `leasesync_test`.
- **Env:** `server/.env` holds `PORT`, `NODE_ENV`, `DATABASE_URL` and `SESSION_SECRET`. The template is `.env.example`. The server loads it with `node --env-file-if-exists=.env`.

## Technical decisions

- **Prisma pinned to 7.10.1.** npm's `latest` tag is an 8.0 pre-release.
- **Generated Prisma client.** Prisma 7 dropped `prisma-client-js`, so the `prisma-client` generator writes `.ts` files to `server/src/generated/prisma`. Node 24 runs them directly. They're gitignored, rebuilt by `npm run db:generate`, and must not be edited.
- **Test reset.** Prisma blocks `migrate reset` when Claude Code runs it, so tests use `migrate deploy` followed by TRUNCATE instead. Don't switch back.
- **Money.** It's stored as whole pence (`rentPence`, `depositPence`).
- **Rent due day.** For monthly rent, `rentDueDay` is 1–31. For weekly rent it's 1–7, with Monday as 1.
- **Postcodes.** They're stored as uppercase with a single space.
- **Rate limits.** Login allows 5 failures per IP and email in 15 minutes. Register allows 10 per IP per hour, or 1000 in tests. The store is in memory, so Playwright always starts a fresh server.
- **Unknown fields.** Tenancy input is `.strict()`, so sending `householdId` returns 400.
- **React Router 8** was added to the client. It's in the build plan's stack.
- **Commits from PowerShell.** Write multi-line commit messages to a file and run `git commit -F <file>`. A PowerShell here-string with quotes gets split into separate pathspecs.
- **Dockerfile.** The build stage runs `npm run build` with a placeholder `DATABASE_URL`, which is needed only for `prisma generate`. The run stage copies `src/generated` and `client/dist` and runs as the `node` user.

## Known issues

- **Disk space on C:.** C: was full, which caused the npm "no space" error, the Node out-of-memory crashes and Docker stopping. The npm cache was moved to `E:\npm-cache`. C: still has only about 3 GB free, so if Docker or Node crash, check free space first.
- **Blocked install scripts.** npm 12 blocks install scripts for argon2, prisma and @prisma/engines. Everything works anyway because argon2 ships prebuilt binaries and the Prisma engines are present. If a fresh install breaks, run `npm install-scripts ls`.
- **Production migrations.** The production image doesn't include the `prisma` CLI, which is a dev dependency, so it can't run `migrate deploy` yet. This needs fixing in Stage 3.
- **Login timing.** Login skips argon2 when the email doesn't exist, which is a small timing difference. Consider fixing it in the Stage 12 security review.
- **Open comments from PR #1 (Stage 1, merged):**
  - Add `AI_MODE: 'fake'` to the Playwright `webServer.env`.
  - Reword the `docker-compose.yml` comment: localhost binding is safe on Docker Desktop, but on Linux it needs Docker Engine 28 or later.
  - Already fixed: `reuseExistingServer` is now `false`.
- **No GitHub CLI.** `gh` isn't installed, so read PR comments through the GitHub REST API instead. The CodeRabbit CLI is at `%LOCALAPPDATA%\Programs\coderabbit\coderabbit.exe`, but no local review results are saved for `stage_2`.
- `docs/LEARNINGS.md` still has empty Stage 1 bullets, and Stage 2 isn't written up.

## Next steps

1. Open a PR for `stage_2`, let CodeRabbit review it, fix any valid findings, and merge when it's green.
2. Fix the 2 open PR #1 comments: `AI_MODE: 'fake'` and the compose comment.
3. Fill in `docs/LEARNINGS.md` for Stages 1 and 2.
4. Start Stage 3 on a new branch (`stage_3`):
   - Set up a Neon project (region nearest the UK, 0.25 CU) with `DATABASE_URL` and `DIRECT_URL`.
   - Set up a Render Free web service from the Dockerfile, with the health check at `/api/health`.
   - Make the start script run `prisma migrate deploy` (the image will need the CLI).
   - Turn Render auto-deploy off and save its deploy hook as a GitHub secret.
   - Write `.github/workflows/ci.yml`: a Postgres service with `TEST_DATABASE_URL`, `npm ci`, `npm audit --audit-level=high`, Playwright install and tests, the HTML report on failure, and the deploy hook on `main`.
   - Turn on branch protection.
