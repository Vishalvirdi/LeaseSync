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
