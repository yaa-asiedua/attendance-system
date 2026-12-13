# MEMORY: read this first

This file carries over the planning chat (12 Dec 2026), so a new chat can continue without starting over.

## What we are building

A **Unit Attendance Management System (UAMS) for a bank department**. Staff scan one QR code on the office wall, log in with their Staff ID and PIN, and tap Clock In or Clock Out. The unit head and the bosses get two emails a day.

**It is NOT a school or class attendance app.** (A school-style app was built here by mistake on 12 Dec; those files have been removed.)

## The full decisions

**All agreed rules, the design and the build steps are in [PROJECT-NOTES.md](PROJECT-NOTES.md). Read it in full before doing anything.**

Short version:
- **Tech:** React + TypeScript + Tailwind (`frontend/`). Node + Express + TypeScript + Prisma + PostgreSQL (`backend/`).
- **Colours:** amber + gray. **Mockups:** https://claude.ai/artifact/GwcXCM5jPMGjSoRXGT9Jyt
- **Status:** before 10:00 AM = Present; 10:00 AM or later = Late. Leave = On Leave. Public holiday = Holiday. No clock-in = Absent.
- **Logout:** staff are logged out automatically right after clocking in or out.
- **Emails:** 10:30 AM morning, 9:30 PM closing, Monday to Friday. Excel + PDF attached to the closing email.
- **No staff photos** in version 1 (initials instead).

## How the owner wants to work

- Explain everything in **plain, simple language**. Avoid technical jargon.
- **Ask before starting each major step.** Don't rush ahead.
- Don't touch the separate "Okponglo Project" (a traffic project).

## Where we are

- **Step 1 (database + demo staff): done, 12 Dec 2026.** Details are under "Step 1" in PROJECT-NOTES.md.
- Demo staff (the owner's choice): Saad (unit head) + Yaa + Benedicta in Operations; Gabby (unit head) + Kabutey in Customer Service; plus an admin account and two demo bosses. Test PIN for all: 123456.
- **Step 2 (login, sessions, roles): done, 12 Dec 2026.** See "Step 2" in PROJECT-NOTES.md. The owner accepted the new login rules "for now" (session lengths, 5-try lockout, PIN rules); they may revisit them.
- **Step 3 (clock-in/out rules): done, 12 Dec 2026.** See "Step 3" in PROJECT-NOTES.md. The owner decided clocking in stays allowed on holidays, weekends and leave days.
- **Open questions** the owner wants to come back to are listed at the end of PROJECT-NOTES.md: whether the admin can clock in, and the step 2 login rules. Raise them when they become relevant.
- **Step 4 (staff screens): done, 13 Dec 2026.** See "Step 4" in PROJECT-NOTES.md. To run everything: `npm run dev` in the main folder, then open http://localhost:5173.
- **Step 5 (admin and unit-head dashboards): done, 13 Dec 2026.** See "Step 5" in PROJECT-NOTES.md. Admin pages are at http://localhost:5173/admin.
- **Step 6 (reports + Excel/PDF): done, 13 Dec 2026.** See "Step 6" in PROJECT-NOTES.md. The attendance % rule was my choice; the owner may want to change it.
- **Step 7 (scheduled emails): done, 13 Dec 2026.** See "Step 7" in PROJECT-NOTES.md. Preview mode until bank IT supplies SMTP details (open question 4).
- **Step 8 (activity log + record corrections): done, 13 Dec 2026.** See "Step 8" in PROJECT-NOTES.md. The database is now UTF-8 (it had been WIN1252); the bank's database must be UTF-8 too.
- **Step 9 (automated tests): done, 13 Dec 2026.** See "Step 9" in PROJECT-NOTES.md. Run `npm test` in the main folder: 105 checks, using a separate `uams_test` database.
- **Step 10 (README + user guides): done, 13 Dec 2026.** See "Step 10" in PROJECT-NOTES.md. All 10 build steps are finished.
- **Next:** nothing planned. Work through the open questions with the owner (end of PROJECT-NOTES.md) and prepare for the bank's IT team (docs/it-handover.md).
