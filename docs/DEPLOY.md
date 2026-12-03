# Deploying LeaseSync (Stage 3)

The live app is one Docker image on **Render** (free), with its database on **Neon** (free).
**GitHub Actions** runs the tests on every pull request, and deploys when `main` passes.
None of these needs a card.

```
PR opened ──► CI: npm ci → npm audit → Playwright tests
merge to main ──► CI tests again ──► (pass) ──► Render deploy hook
Render: build Dockerfile → start: prisma migrate deploy → node src/index.js
```

## 1. Neon: the database

1. Sign up at neon.com (no card) and create a project called `leasesync`.
   - **Region:** the one nearest the UK, e.g. *AWS Europe (London)* or *Frankfurt*.
   - **Postgres version:** 17.
2. In **Settings → Compute**, set the maximum size to **0.25 CU**, so the project stays inside the free hours.
3. Open **Connect** and copy two connection strings:
   - **Pooled** (the host contains `-pooler`): this becomes `DATABASE_URL`.
   - **Direct** (no `-pooler`): this becomes `DIRECT_URL`.

   Both end in `?sslmode=require`. Keep them private: they include the password.

## 2. Render: the web service

1. Sign up at render.com with GitHub, then click **New → Web Service** and pick the `LeaseSync` repo.
   - **Language:** Docker. **Branch:** `main`. **Instance type:** Free.
   - **Health check path:** `/api/health`.
2. Under **Environment**, add these variables:

   | Key | Value |
   |---|---|
   | `DATABASE_URL` | Neon **pooled** URL |
   | `DIRECT_URL` | Neon **direct** URL |
   | `SESSION_SECRET` | a long random string (see below) |

   Make the secret with: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

   Don't set `PORT` (Render sets it), and don't set `ALLOWED_ORIGINS` (it's for local dev only).
3. Under **Settings → Build & Deploy**, set **Auto-Deploy** to **Off**. CI deploys instead, and only after the tests pass.
4. On the same page, copy the **Deploy Hook** URL. It's secret: anyone with it can trigger a deploy.

Each time the server starts, it runs `prisma migrate deploy` (it only adds new migrations, never deletes data), and then starts the app.

## 3. GitHub: secret and branch protection

1. In the repo, go to **Settings → Secrets and variables → Actions → New repository secret**.
   - Name: `RENDER_DEPLOY_HOOK_URL`. Value: the Render deploy hook URL.
2. Go to **Settings → Branches → Add branch ruleset** (or a classic branch protection rule) for `main`:
   - Require a pull request before merging.
   - Require status checks to pass, and pick **test**. It appears after CI has run once.
3. Go to **Settings → Code security** and turn on **Dependabot alerts**.

## 4. Check it works (Stage 3 "done when")

1. Open a PR. The **CI / test** check should go green.
2. Merge it. Under **Actions**, the run should do **test**, then **deploy**, and Render should show a new deploy.
3. Open `https://<your-service>.onrender.com/api/health`. It should show `{"ok":true}`.
   The first request after 15 idle minutes takes about a minute while the free service wakes up.
4. Register on the live site with a made-up email. That proves the database, migrations and sessions all work.

## 5. Stage 9: forwarded letters and the hourly tick

**Gmail (once):** use a separate, personal Gmail just for LeaseSync (e.g. `leasesync.in@gmail.com`).

1. Turn on **2-Step Verification** (Google Account → Security).
2. Create an **app password** (Google Account → Security → App passwords). Copy the 16 characters.
3. In Gmail: **Settings → See all settings → Forwarding and POP/IMAP → Enable IMAP → Save**.

**Render → Environment:**

| Key | Value |
|---|---|
| `INBOX_ADDRESS` | the Gmail address, e.g. `leasesync.in@gmail.com` |
| `IMAP_USER` | the same address |
| `IMAP_PASSWORD` | the app password (not your Google password) |
| `CRON_SECRET` | a new long random string (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |

**GitHub → Settings → Secrets and variables → Actions:**

| Secret | Value |
|---|---|
| `APP_URL` | `https://<your-service>.onrender.com` (no slash at the end) |
| `CRON_SECRET` | the same value as on Render |

**Check it ("done when"):**

1. On the live site, open **Documents** and copy your forwarding address (`…+xxxxxxxxxx@gmail.com`).
2. From any email account, send yourself a **made-up** rent increase email, then forward it to that address.
3. In GitHub, go to **Actions → Tick → Run workflow**. The log ends with counts like `"created":1`.
4. Open **Review** on the live site: the email is there as a letter, read by AI.

The tick then runs every hour by itself. GitHub pauses scheduled workflows in repos with no activity for 60 days; a push or a manual run starts them again.

## 6. Stage 10: reminder emails

Reminders are sent by the same hourly tick, from the same Gmail (its app password works for sending too).

**Render → Environment:**

| Key | Value |
|---|---|
| `MAIL_MODE` | `smtp` |
| `APP_URL` | `https://<your-service>.onrender.com` (no slash at the end), used for links in emails |
| `MAIL_FROM` | optional, e.g. `LeaseSync <leasesync.in@gmail.com>` |

`SMTP_USER` and `SMTP_PASSWORD` are optional: if empty, `IMAP_USER` and `IMAP_PASSWORD` are used.

**Check it ("done when"):**

1. On the live site, add a key date for **tomorrow** (Calendar → Add a key date).
2. In GitHub, **Actions → Tick → Run workflow**. The log shows `"reminders":{"emails":1,...}`.
3. The email arrives at your account's address. Run the workflow again: no second email.
4. In **Settings**, turn off "1 day before", add another key date for tomorrow, run the workflow: no email.

## If something fails

- **CI `npm audit` fails:** a dependency has a known high-severity hole. Run `npm audit` locally, then update the package.
- **Render logs show `P1001` (can't reach the database):** check that `DATABASE_URL` and `DIRECT_URL` are set and end in `?sslmode=require`.
- **Render logs show `SESSION_SECRET is not set`:** add it under Environment.
- **The deploy job fails with "Secret RENDER_DEPLOY_HOOK_URL is not set":** do step 3.1.
- **The Tick run fails with 401:** `CRON_SECRET` differs between GitHub and Render (or is under 16 characters).
- **The tick says `"inbox":{"error":true}`:** check `IMAP_USER`, `IMAP_PASSWORD` (an app password) and that IMAP is on in Gmail.
- **An email doesn't appear:** it must be sent to the full `+token` address from Documents. An old address stops working after "New address".
