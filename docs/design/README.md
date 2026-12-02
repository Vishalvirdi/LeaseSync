# LeaseSync design mock-ups

These are the target designs for each screen. Build each one in the stage it belongs to, and use the shared layout that already exists:
- `AppShell.jsx`: the sidebar and top bar.
- `AuthLayout.jsx`: the sign-up and log-in layout.

The mock-ups show the **look**. Where one contradicts the build plan, the law or `CLAUDE.md`, the build plan and `CLAUDE.md` win. The changes needed are listed below.

## Screens

| File | Screen | Build-plan stage | Status |
|---|---|---|---|
| `01-sign-up.png` | Sign up / Log in | 2 | ✅ Built (`AuthForm.jsx`, `AuthLayout.jsx`) |
| `02-home-dashboard.png` | Home | 4 (and 6–7 for the cards) | 🟡 Built with real data only (`Dashboard.jsx`) |
| `04-calendar.png` | Calendar | 4 | ⬜ Next |
| `05-documents.png` | Documents (upload, stored files, email forwarding) | 5 (upload), 9 (email forwarding) | ✅ Upload, list and page viewer built (`Documents.jsx`); email forwarding comes in Stage 9 |
| `06-review-terms.png` | Review extracted terms | 6 | ✅ Built (`Review.jsx`): term cards with quote, page, confidence, Check this, and Confirm/Edit/Skip beside a highlighted page |
| `07-clause-checks*.png` | Clause checks and the move-out planner | 7 | ✅ Built (`Clauses.jsx`): flags with quote and Shelter link, rule dates, move-out planner, rent increase checker. No "draft notice letter" (not in plan) |
| `08-ask.png` | Ask your agreement | 8 | ✅ |
| `09-settings.png` | Settings: reminders, flatmates, privacy, delete account | 10, 11, 12 | ⬜ |

## Changes that apply to every screen

- **No full street address.** Show the nickname and postcode only ("Flat 2 · N5 1AA"), never "34 Highbury Park". This is the data-minimisation rule in the build plan.
- **No "AST" or "Assured Shorthold".** Since 1 May 2026, tenancies in England are periodic. Use "Rules: England, from 1 May 2026". Clause checks may *quote* an agreement that says "assured shorthold" and flag it as out of date.
- **No made-up data.** No invented scheme references, EPC bands, council tax bands or file counts. Show real data, or an empty state or "Coming soon" card.
- **No security claims we can't back up.** Don't say "end-to-end encrypted", "GDPR anonymised" or "never sold". Say what the code actually does, e.g. "personal details are removed before AI reads anything".
- **No SMS.** The plan only has email reminders.
- **Keep the sidebar nav honest.** Badges like "5 to review" and "2 flags" are real counts, not decoration. Pages that don't exist yet show "Soon".
- Every page keeps the not-legal-advice footer with Shelter and Citizens Advice. Every rule result shows its date and source link.

## Notes per screen

**04 Calendar (Stage 4)**
- A hand-built month grid using React, Tailwind and `server/src/rules/` (the user chose this over FullCalendar). Month and List views, and the filter chips.
- The ICS feed panel: the private URL (only the token's hash is stored), Copy, Regenerate link, and the Google and Apple setup steps.
- "Automated alerts" means email only, and comes in Stage 10.
- Bank holidays: only show them if they come from a real source.

**05 Documents (Stage 5)**
- The plan's limits: **10 MB and 60 pages for a PDF, or up to 20 photos**. Types are PDF, JPEG and PNG, checked by their first bytes. No HEIC, and not 50 MB.
- Document kinds in the plan are AGREEMENT and LETTER. A gas certificate or inventory would need a new kind, so ask first.
- The "Forward landlord emails" card is Stage 9.

**06 Review terms (Stage 6)**
- Matches the plan: each term shows its quote, page and confidence, with Confirm, Edit and Skip buttons, and the source page highlighted.
- Below 0.7 confidence, show "Check this". A term whose quote isn't on its page is dropped.

**07 Clause checks and the move-out planner (Stage 7)**
- Flags say "**may** no longer apply", with a Shelter link and "Rules: England, from 1 May 2026".
- They're plain functions with tests, not AI conclusions.
- The move-out planner uses `noticeToLeaveBy()` from `server/src/rules/`.
- The "Download draft notice letter" button isn't in the plan, so ask first.

**08 Ask (Stage 8)**
- 20 questions per day.
- Every answer quotes a clause with its page, or says "I couldn't find that in your agreement".
- Questions aren't stored.

**09 Settings (Stages 10–12)**
- Reminders by email only, with the 7-days and 1-day defaults (Stage 10).
- Flatmates: owner invites, members, and the joint-tenancy note (Stage 11).
- Download my data and Delete account (Stage 12).
- The forwarding address and calendar link reuse the Stage 9 and Stage 4 features.
