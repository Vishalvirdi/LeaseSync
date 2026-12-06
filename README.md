# LeaseSync

**Know your tenancy. Never miss a date.**

LeaseSync turns a tenancy agreement into a calm calendar of rent, deadlines and rights, for **private renters in England**. Upload your agreement and AI reads the key terms, each quoted with its page number. You check and confirm every term. Plain, tested rules then work out your dates and flag clauses that may be out of date under the rules from **1 May 2026**.

> ⚖️ **LeaseSync explains your agreement; it isn't legal advice.** For your situation, contact [Shelter](https://england.shelter.org.uk/housing_advice) or [Citizens Advice](https://www.citizensadvice.org.uk/housing/).
>
> 🧪 **Use made-up agreements only.** On Gemini's free tier, Google may use what you send to improve its products. Never upload a real agreement until you've moved to a paid tier where prompts aren't used for training.

<!-- Demo GIF: record 60 seconds on the live site with a made-up agreement
     (sign up, upload, review terms, calendar, ask), save it as docs/demo.gif,
     then replace this comment with:
     ![LeaseSync demo](docs/demo.gif) -->

**Live site:** https://leasesync.onrender.com (use made-up agreements only)


**Live demo:** https://github.com/user-attachments/assets/ceaaafc0-e39e-4f83-b55c-6b7a0ebe21f6 
---

## Contents

- [Status](#status)
- [Features](#features)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Run it yourself (no AI needed)](#run-it-yourself-no-ai-needed)
- [Run it with an AI assistant (copy-paste prompts)](#run-it-with-an-ai-assistant-copy-paste-prompts)
- [Configuration](#configuration)
- [Tests and checks](#tests-and-checks)
- [Security and privacy](#security-and-privacy)
- [Project structure](#project-structure)
- [Deploying](#deploying)
- [Troubleshooting](#troubleshooting)
- [What I'd add next](#what-id-add-next)

---

## Status

All 12 stages of the build plan are built and merged into `main`. CI runs all 134 Playwright tests on every pull request and push to `main`. The launch checklist is in [docs/SECURITY.md](docs/SECURITY.md).

| Stage | What | Status |
|---|---|---|
| 1 | Setup: Express, React, Docker Postgres, Playwright, Dockerfile | ✅ |
| 2 | Accounts, households, tenancies | ✅ |
| 3 | CI on GitHub Actions, production migrations, deploy (Render + Neon) | ✅ |
| 4 | Key dates, calendar, private calendar feed (ICS) | ✅ |
| 5 | Upload agreements, read them page by page, remove personal details | ✅ |
| 6 | AI reads the key terms; you review and confirm them | ✅ |
| 7 | Date calculator and clause checks (plain code, no AI) | ✅ |
| 8 | Ask your agreement: answers quote the clause and page | ✅ |
| 9 | Forward landlord emails; letters are read and checked; hourly tick | ✅ |
| 10 | Reminder emails 7 days and 1 day before each date | ✅ |
| 11 | Shared tenancy: invite flatmates (owner and member roles) | ✅ |
| 12 | Security review, privacy page, download my data, delete account | ✅ |

---|---|---|
| 1 | Setup: Express, React, Docker Postgres, Playwright, Dockerfile | ✅ |
| 2 | Accounts, households, tenancies | ✅ |
| 3 | CI on GitHub Actions, production migrations, deploy guide | ✅ Code done. Neon and Render accounts still to set up ([docs/DEPLOY.md](docs/DEPLOY.md)) |
| 4 | Key dates, calendar, private calendar feed (ICS) | ✅ |
| 5 | Upload agreements, read them page by page, remove personal details | ✅ |
| 6 | AI reads the key terms; you review and confirm them | ✅ |
| 7 | Date calculator and clause checks (plain code, no AI) | ✅ |
| 8–12 | Ask your agreement, forwarded emails, reminders, flatmates, launch checklist | Planned ([Roadmap](#roadmap)) |

---

## Features

### Accounts and security
- **Sign up and log in** on a split-screen page that fits on one screen. Sign-up asks for your name, an optional UK postcode (checked with the free postcodes.io service), your email and a password.
- **Strong passwords** are required: 10+ characters with lowercase, uppercase, a number and a special character. A live checklist shows which rules you've met.
- Sign-up also asks you to tick that you understand **LeaseSync isn't legal advice**.
- Sessions are stored in Postgres in an httpOnly, sameSite cookie (`Secure` in production). Passwords are hashed with argon2.
- Rate limits: a lock after 5 wrong passwords, plus per-IP limits on login, sign-up, uploads and AI reading.

### Tenancies
- **Several tenancies per account**, shown as tiles with the nickname, postcode, rent and due day, start date, deposit and scheme.
- Add, edit and delete tenancies. Deleting asks first in a centred dialog, and removes that tenancy's dates and documents too.
- A **switcher in the sidebar** chooses which tenancy Home, Calendar, Documents, Review and Clause checks show.
- A nickname ("Flat 2") and postcode only. **Your full address is never stored.**

### Home
- A greeting, the **next rent payment** ("Due in 6 days"), the deposit and scheme, and how much notice you give to leave.
- **Coming up:** the next rent days, plus your key dates and the dates the rules worked out.
- A card that flags **"N clauses may no longer apply"**, or a link to plan a move-out.

### Calendar
- A month grid (Monday to Sunday) and a list view, with filters (rent, inspections, safety, notices, other) and Previous, Next and Today buttons.
- Rent is calculated, not typed in. **Rent on the 31st falls on 28 or 29 Feb** and on the 30th in shorter months.
- Add your own key dates: inspections, gas safety visits, notice deadlines.
- A **private calendar link** for Google Calendar, Apple Calendar or Outlook. Rent repeats automatically. Only a SHA-256 hash of the link is stored, and making a new link stops the old one working.

### Documents
- **Drag and drop or browse:** up to 10 PDFs at once, each up to 60 pages and 10 MB. Files you pick or drop are added to the list, and each has a remove button.
- File types are checked by their **first bytes**, not their name, so a renamed `.exe` is refused.
- Files are processed **in memory only** and never written to disk. **Only the cleaned text of each page is stored, never the file.**
- **Personal details are removed before anything is saved:**
  - your name becomes `[TENANT_1]`, and names you list (landlord, agent, flatmates) become `[NAME_2]` and so on;
  - emails become `[EMAIL]` and phone numbers `[PHONE]`;
  - sort codes, account numbers and IBANs become `[BANK]`;
  - postcodes become `[POSTCODE]` and street addresses `[ADDRESS]`;
  - hidden invisible characters are stripped.
- A page viewer highlights the placeholders. Click a title to open its pages.

### AI term reading and Review
- After you upload an agreement, AI reads **15 key terms**:
  - rent amount, how often it's paid, due day, start date;
  - deposit and deposit scheme, notice to leave;
  - who handles repairs, bills, council tax, the garden and pets;
  - whether the agreement mentions a fixed term, a break clause or a rent review.
- Every term comes with the **exact quote** and its **page number**. **If the quote isn't really on that page, the term is dropped.** Terms under 70% confidence get a **Check this** badge.
- On **Review**, each term sits beside its page with the quote highlighted, plus **Confirm**, **Edit** and **Skip** buttons. Nothing reaches your tenancy until you confirm it.
- A progress card shows each step ticking off (uploading, reading pages, removing personal details, asking AI, checking quotes), with Try again if Google's AI is busy.

### Clause checks and key dates (no AI)
- Small functions with tests, each giving a one-line explanation, a source link and "Rules: England, from 1 May 2026":
  - **Earliest next rent increase:** 12 months after the last increase or the start.
  - **Next gas safety check:** 12 months after the last one.
  - **Clauses that may no longer apply:** fixed term, break clause and rent review clauses, each with its quote and page and a link to Shelter.
- **Move-out planner:** pick a leaving date to see "Give notice by …", and add it to your calendar. For example, leave on 31 March, give notice by 31 January.
- **Rent increase checker:** flags notice under 2 months, or less than 12 months since the last increase.
- These dates appear in the calendar and the calendar feed, and are **recalculated automatically** whenever your details or confirmed terms change.

### Ask your agreement
- Ask a question in plain English ("Can I have a pet?"). The answer quotes the clause and its page, and **every quote is checked against the page**. If nothing is found, it says "I couldn't find that in your agreement."
- 20 questions a day. Questions and answers are never stored.

### Forwarded letters
- Each tenancy has a private forwarding address (`leasesync.in+…@gmail.com`). Forward a landlord or agent email, and an hourly job reads it, PDF attachments included, removing personal details first.
- AI reads what the letter is about and its dates. A rent increase with **less than 2 months' notice**, or within 12 months of the last one, is flagged with the rule and a Shelter link.
- Letter text is deleted after 30 days.

### Reminder emails
- Emails **7 days and 1 day before** each rent day and key date (on by default), and optionally on rent day itself. Each says what the date means, with a link to the rule.
- One email per person per day. A reminder is never sent twice, even if the job runs twice.

### Flatmates
- The owner invites joint tenants with a **single-use link that expires in 7 days**. Flatmates see the tenancy, terms, dates and Ask, and choose their own reminders.
- Only the owner can invite, remove flatmates, mark a tenancy ended or delete it. A removed flatmate loses access immediately.

### Privacy
- A [privacy page](https://leasesync.onrender.com/privacy) says what's kept, for how long, and why.
- **Download my data** gives everything as a readable **PDF** report (with a JSON copy for other apps). **Delete account** (password needed) deletes everything at once, and a test proves it.
- Mark a tenancy **ended**, and its documents' text is deleted 90 days later.

### Design
- Teal brand, LeaseSync logo and favicon, a sidebar layout, centred loaders, a centred confirm dialog, and a not-legal-advice footer on every page.
- It works on phones (the sidebar becomes a compact top menu) and respects "reduce motion".
- The design mock-ups for every stage are in [docs/design/](docs/design/README.md).

---

## How it works

```mermaid
flowchart LR
  U[Browser<br/>React + Vite + Tailwind] -->|JSON, session cookie| S[Express server]
  S --> R[rules/<br/>plain tested functions]
  S --> DB[(PostgreSQL<br/>Prisma)]
  S -->|redacted text only| G[Gemini API<br/>ai/gemini.js only]
  C[Google / Apple Calendar] -->|private .ics link| S
  S -.->|in production| N[(Neon Postgres)]
  T[GitHub Actions<br/>hourly tick] -->|secret header| S
  S <-->|IMAP: forwarded letters<br/>SMTP: reminders| M[Gmail]
```

**From upload to calendar:**

1. **Upload:** the PDF is read page by page in memory with `unpdf`.
2. **Redact:** names, contacts, bank details and addresses become placeholders. Only this cleaned text is stored.
3. **Read terms:** all the cleaned pages go to Gemini **in one request**. This is not RAG; there's no vector database, because a 40-page agreement fits in one call. The text is sent as data inside `<agreement>` tags, with an instruction never to follow instructions inside it, and the model gets no tools. The answer is checked with Zod and retried once.
4. **Verify:** every quote must be found on the page it names, or the term is dropped.
5. **Review:** you confirm, edit or skip each term. Confirmed values update your tenancy.
6. **Rules:** plain functions in `server/src/rules/` work out your dates and flags. They're saved, then shown in the calendar, on Home and in the calendar feed.

**Why the AI only reads and quotes:** AI is unreliable at arithmetic and at legal conclusions, and plain functions are easy to test. When the law changes, the rule and its test change in one file.

**If Gemini is busy:** each call has a 45-second limit. The app falls back from `gemini-3.5-flash` to `gemini-3.5-flash-lite` to `gemini-3.1-flash-lite`, and tries the whole set twice before saying "busy, try again". Your document is already saved by then.

---

## Tech stack

Everything is free.

| Area | Choice |
|---|---|
| Frontend | React 19, Vite 8, Tailwind CSS 4, React Router 8 (plain JavaScript, no TypeScript) |
| Backend | Node.js 24, Express 5, Zod 4, helmet, express-rate-limit |
| Database | PostgreSQL 17 and Prisma 7 (Docker locally, Neon in production) |
| Login | express-session, connect-pg-simple, argon2 |
| Uploads | multer (memory only), unpdf |
| Email | imapflow and mailparser (forwarded letters), nodemailer (reminders), through one Gmail |
| AI | Gemini API free tier via `@google/genai` |
| Tests | Playwright (UI, API and logic tests): 134 tests |
| CI/CD | GitHub Actions (tests, audit, deploy hook), Docker, Render |

---

## Run it yourself (no AI needed)

### 1. What you need

- **Node.js 24** (LTS) and npm
- **Docker Desktop**, for the local PostgreSQL database
- **Git**
- *Optional:* a **free Gemini API key** from [Google AI Studio](https://aistudio.google.com/). **Don't add billing.** Without one, everything works except AI term reading.

### 2. Get the code and install

```bash
git clone https://github.com/Vishalvirdi/LeaseSync.git
cd LeaseSync
npm install
```

### 3. Start the database

```bash
docker compose up -d
```

This starts PostgreSQL 17 on **localhost:5433**. It's 5433, not 5432, so it doesn't clash with any Postgres already installed on your computer.

### 4. Create your settings file

Copy `.env.example` to **`server/.env`**:

```bash
# macOS / Linux / Git Bash
cp .env.example server/.env
# Windows PowerShell
Copy-Item .env.example server\.env
```

Then open `server/.env` and:
- set `SESSION_SECRET` to a long random string. You can make one with:
  `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
- optionally, paste your `GEMINI_API_KEY`.

> `server/.env` is ignored by git. Never commit it.

### 5. Set up the database tables

```bash
cd server
npx prisma migrate deploy
cd ..
```

*Optional demo data:* set `SEED_PASSWORD=YourDemoPassword1!` in `server/.env`, then run `npm run db:seed --workspace server`. This creates "Flat 2" for `demo@leasesync.test`.

### 6. Start the app

Use **two terminals** in the project folder:

```bash
npm run dev:server   # API on http://localhost:3000 (restarts when you save)
npm run dev:client   # Website on http://localhost:5173
```

Open **http://localhost:5173**, create an account, add a tenancy, and upload a **made-up** agreement.

### Stopping

Press `Ctrl+C` in both terminals, then run `docker compose stop`. Your data is kept.

---

## Run it with an AI assistant (copy-paste prompts)

If you use an AI coding assistant that can run commands in your terminal, such as **Claude Code**, you can paste these prompts. The project's rules for AI assistants are in [`CLAUDE.md`](CLAUDE.md), and the prompts tell the assistant to read them first.

### Prompt 1: set up and run the app

```text
Read CLAUDE.md and README.md in this project first.

Then set up and run LeaseSync locally, step by step, explaining each step simply:
1. Check that Node.js 24, npm, Git and Docker Desktop are installed and running.
   If something is missing, stop and tell me what to install. Don't install it yourself.
2. Run `npm install` in the project root.
3. Start the database with `docker compose up -d` and wait until it is healthy
   (PostgreSQL on localhost:5433).
4. If server/.env doesn't exist, create it from .env.example and put a long random
   SESSION_SECRET in it. Never print the secret or any API key, and never commit .env.
   Leave GEMINI_API_KEY empty unless I give you one.
5. Apply the database migrations: in the server folder, run `npx prisma migrate deploy`.
6. Start `npm run dev:server` and `npm run dev:client` in the background.
7. Check http://localhost:5173/api/health returns {"ok":true}, then tell me to open
   http://localhost:5173.

Only use made-up tenancy agreements. Don't commit or push anything.
```

### Prompt 2: run all the tests

```text
Read CLAUDE.md first. Make sure the Docker database is running (docker compose up -d),
then run the full Playwright suite with `npx playwright test`. Tests use AI_MODE=fake,
so nothing is sent to Google. Tell me how many passed. If any fail, show me the error,
explain the cause simply, and ask before changing any code.
```

### Prompt 3: run the AI accuracy check (needs a Gemini key)

```text
Read CLAUDE.md first. My GEMINI_API_KEY is already in server/.env. Don't print it.
Run `npm run try-ai`. It sends 10 made-up and 3 hostile agreements to the real Gemini
and scores the answers. Tell me the score, whether it reached 90%, and whether any
hostile agreement fooled it.
```

### Prompt 4: work on the next stage

```text
Read CLAUDE.md, README.md and docs/design/README.md. Then read "What I'd add next" in README.md.
Pick one idea, and list the files and steps for it, but don't write code yet. Follow every rule in
CLAUDE.md (plain JavaScript, Playwright tests for every feature, Zod on every input,
household filtering on every query, only ai/gemini.js talks to Gemini, no new library
without asking me).
```

> 💡 Assistants that can't run commands can still help: paste the "Run it yourself" steps and ask them to explain any error you see.

---

## Configuration

All settings live in **`server/.env`**; see [`.env.example`](.env.example).

| Variable | Needed | What it does |
|---|---|---|
| `PORT` | yes | API port (3000 locally; set by Render in production) |
| `NODE_ENV` | yes | `development` locally, `production` live, `test` in tests |
| `DATABASE_URL` | yes | Postgres connection (local: `postgresql://leasesync:leasesync@localhost:5433/leasesync`) |
| `DIRECT_URL` | production | Neon's direct, non-pooled URL, used for migrations |
| `SESSION_SECRET` | yes | A long random string that signs login cookies |
| `ALLOWED_ORIGINS` | dev only | `http://localhost:5173`, so the Vite page can call the API |
| `GEMINI_API_KEY` | for AI | A free Google AI Studio key (no billing) |
| `GEMINI_MODEL` | no | Main model (default `gemini-3.5-flash`) |
| `GEMINI_FALLBACK_MODELS` | no | Tried when the main model is busy (default `gemini-3.5-flash-lite,gemini-3.1-flash-lite`) |
| `GEMINI_TIMEOUT_MS` | no | Time limit per AI call (default `45000`) |
| `AI_MODE` | no | `real` (default) or `fake` (saved answers, used by tests) |
| `SEED_PASSWORD` | no | Password for the demo account created by `db:seed` |
| `INBOX_ADDRESS` | for letters | The Gmail address letters are forwarded to |
| `IMAP_USER`, `IMAP_PASSWORD` | for letters | That Gmail and its app password (empty: the inbox isn't read) |
| `CRON_SECRET` | for the tick | The secret GitHub Actions sends to `POST /api/cron/tick` (16+ characters) |
| `MAIL_MODE` | no | `smtp` sends reminder emails; `console` (default) only logs the subject |
| `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | no | Sending account (defaults to the `IMAP_*` ones) and From line |
| `APP_URL` | production | The site's address, for links in emails and invites |

---

## Tests and checks

```bash
npx playwright test        # all 134 tests (the database must be running)
npm run test:live          # smoke tests against the live site (no AI calls)
npm run audit              # security audit: fails on high or critical issues
npm run try-ai             # real-Gemini accuracy check (needs GEMINI_API_KEY)
```

- Tests build the app and run it on port **3100** against a separate **`leasesync_test`** database, which is emptied before each run.
- Tests always use **`AI_MODE=fake`**: AI answers come from `tests/fixtures/ai/`, so nothing is sent to Google.
- Test PDFs are **generated as made-up agreements** by `tests/fixtures/pdf.js`.

| Test file | Covers |
|---|---|
| `health.spec.js` | Health check, JSON 404s, redirect to Log in |
| `auth.spec.js` | Sign-up, login, password rules, postcode, rate limits, other households, Origin checks, Home |
| `tenancies.spec.js` | Several tenancies, tiles, edit, delete (with its dates and documents), switching |
| `calendar.spec.js` | Key dates, calendar range, the calendar feed (repeat rule, no personal data, old link returns 404) |
| `documents.spec.js` | Upload limits, file-type checks, redaction (`[BANK]`, never digits), multi-file upload, delete dialog |
| `redact.spec.js` | Redaction rules and first-byte file-type detection |
| `terms.spec.js`, `ai.spec.js` | AI terms: quote checks, dropped made-up quotes, Check this, confirm, edit, skip, busy AI, prompt safety |
| `rules.spec.js`, `rules7.spec.js` | Rent dates, month ends, leap years, clock changes, notice, rent increases, gas safety, clause flags |
| `checks.spec.js` | Rule dates in the calendar, flags appearing and clearing, move-out planner, rent increase checker |
| `ask.spec.js` | Ask: quoted answers, made-up quotes dropped, "couldn't find", the daily limit |
| `letters.spec.js` | Forwarding addresses, emailed letters, duplicates, attachments, rent increase flags, the tick's secret |
| `reminders.spec.js` | Reminder settings; the tick twice sends one email; turned-off reminders aren't sent |
| `flatmates.spec.js` | Invites (two browsers), removed member gets 404, members can't remove anyone, expired invite gets 410 |
| `privacy.spec.js` | Delete account deletes every row, download my data, ended tenancies' text deleted after 90 days |

**CI:** every pull request and push to `main` runs `npm ci`, the audit and all Playwright tests on GitHub Actions. Pushes to `main` that pass also trigger a deploy.

---

## Security and privacy

- **Data minimisation:** a nickname and postcode, never a full address. Bank details are never stored, because they're redacted before saving.
- **Every query is filtered by your household.** Another household's data returns 404.
- **Input:** Zod checks every request, and unknown fields are rejected.
- **Cross-site protection:** change requests must come from this site (Origin check) and be JSON. Uploads are the one exception to the JSON rule, but still need the right Origin.
- **Uploads:** memory only, size, page and count limits, file types checked by their first bytes, and the original file never stored.
- **AI:** only redacted text is sent, as data inside tags, with no tools. Answers are Zod-checked, every quote is verified against its page, and nothing is used until you confirm it. Prompts are never logged.
- **Calendar feed:** only a SHA-256 hash of the secret link is stored, and making a new link stops the old one working.
- **Headers and errors:** helmet is on, and stack traces never reach the browser. Logs contain no agreement text, names, addresses or bank details.
- **Secrets** live in `server/.env` (ignored by git) and in Render or GitHub secrets.
- **Dependencies:** `npm run audit` runs in CI, and Dependabot checks npm packages and GitHub Actions weekly. One documented exception is listed in `scripts/audit.mjs`, with the reason.
- **Retention:** letter text goes after 30 days, agreement text 90 days after a tenancy is marked ended, and everything at once with Delete account.

The full security table, row by row with the code and the test for each, is in **[docs/SECURITY.md](docs/SECURITY.md)**.

---

## Project structure

```
leasesync/
├─ CLAUDE.md                  # rules and project notes for AI coding assistants
├─ README.md                  # this file
├─ docker-compose.yml         # local PostgreSQL 17 on port 5433
├─ Dockerfile                 # production image: builds client, runs migrations, starts server
├─ playwright.config.js       # test server on :3100, test database, AI_MODE=fake
├─ .github/workflows/        # ci.yml (tests, audit, deploy hook), tick.yml (hourly job)
├─ scripts/                   # audit.mjs, try-ai.mjs
├─ docs/
│  ├─ DEPLOY.md               # Neon, Render, GitHub and Gmail setup, step by step
│  ├─ SECURITY.md             # the security table and launch checklist
│  ├─ LEARNINGS.md
│  └─ design/                 # screen mock-ups for every stage, plus notes
├─ client/                    # React + Vite + Tailwind
│  ├─ public/leasesync-logo/  # logo and favicons
│  └─ src/
│     ├─ pages/               # AuthForm, Dashboard, Calendar, MyTenancy, Documents, Review, Clauses, Ask, Settings, Join, Privacy
│     ├─ components/          # AppShell, AuthLayout, ConfirmDialog, AiProgress, PageLoader, icons…
│     ├─ api.js  auth.jsx  tenancy.jsx  keyDates.js
├─ server/                    # Express + Prisma + Zod
│  ├─ prisma/                 # schema.prisma, migrations/, seed.js
│  └─ src/
│     ├─ routes/              # auth, tenancies, dashboard, calendar, ics, documents, terms, checks, ask, inbox, cron, settings, household, account
│     ├─ ai/                  # gemini.js (the ONLY file that talks to Gemini), terms.js
│     ├─ rules/               # rent, dates, notice, rentIncrease, gasSafety, clauses, sources
│     ├─ lib/                 # redact, files, quotes, ics, postcode, recalculate, validate, email, inbox, mail, reminders
│     └─ middleware/          # requireAuth, loadTenancy, security (Origin, rate limits)
└─ tests/                     # Playwright *.spec.js, fixtures/ (made-up PDFs, fake AI answers)
```

---

## Deploying

The live setup is free: **Render** runs the Docker image, **Neon** hosts the database, and **GitHub Actions** runs the tests and deploys. The server applies new database migrations each time it starts.

Step-by-step setup: **[docs/DEPLOY.md](docs/DEPLOY.md)**.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `P1001: Can't reach database server at localhost:5433` | Start Docker Desktop, then run `docker compose up -d` |
| Port 5432 already in use | That's expected: LeaseSync uses **5433** on purpose |
| "Bad origin" when logging in from `localhost:5173` | Put `ALLOWED_ORIGINS=http://localhost:5173` in `server/.env` and restart `dev:server` |
| A new database column is missing after pulling | In `server/`, run `npx prisma migrate deploy` |
| "AI reading is not set up yet" | Add `GEMINI_API_KEY` to `server/.env` and restart `dev:server` |
| "Google's AI is very busy right now" | The free tier is overloaded. Wait a minute and press **Try again**; the document is already saved |
| Docker or Node crash with "out of memory" or "no space" | Free disk space on the system drive. Docker and Node need a few GB |
| Changes don't appear | Refresh the browser. `dev:server` restarts on save, but restart it after editing `.env` |

---

## What I'd add next

- **A paid AI tier** where prompts aren't used for training, then real agreements (after reading the UK ICO's guidance on personal data). Only `server/src/ai/gemini.js` changes.
- **Photos and scanned PDFs**, read through Gemini page transcription.
- **Landlord edition:** several properties, with a tracker for safety certificates and renewal dates.
- **Wales and Scotland** rule sets, with the rules split by country.
- **Repair log with photos** (needs file storage such as Cloudflare R2).
- **Move-in and move-out checklist** to help get the deposit back.

> *"The AI only reads and quotes; dated, tested functions do every date calculation and rule check, so when the law changes I update one file and its tests."*

---|---|
| 6 follow-up | Read **photos and scanned PDFs** through Gemini page transcription |
| 8 | **Ask your agreement:** plain-English questions, answered with the clause and page (20 a day) |
| 9 | **Forward landlord emails** to a private address; letters are read and checked (for example, rent increase notices) |
| 10 | **Email reminders** 7 days and 1 day before each date |
| 11 | **Shared tenancies:** invite flatmates with owner and member roles |
| 12 | Security review, privacy page, **Delete my account**, demo GIF, launch checklist |

Later ideas: a landlord edition, rules for Wales and Scotland, a repair log with photos, and a move-in and move-out checklist.

---

*LeaseSync explains your agreement; it isn't legal advice. Rules: England, from 1 May 2026. Get help from [Shelter](https://england.shelter.org.uk/housing_advice) or [Citizens Advice](https://www.citizensadvice.org.uk/housing/).*
