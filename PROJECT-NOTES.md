# Unit Attendance Management System (UAMS): project notes

These are the agreed decisions and the current status, recorded on 12 December 2026 before building started.
The full original requirements are in the brief the owner supplied (sections 1–24). Where this file and the brief differ, this file wins: these are the owner's later decisions.

## Folders

- `backend/`: Node.js + Express + TypeScript, Prisma, PostgreSQL, scheduled emails, Excel/PDF exports, tests.
- `frontend/`: React + TypeScript + Tailwind CSS, Recharts, Lucide icons.

## Design (approved)

- Colours: **amber and gray** (amber `#F59E0B` for buttons and highlights, dark gray `#292524` for headers and the menu), Inter font.
- Status colours: green = Present, orange = Late, red = Absent, gray = Not Recorded, blue = Clocked Out, purple = On Leave / Holiday.
- Mockups and the working clock-in/out demo: https://claude.ai/artifact/GwcXCM5jPMGjSoRXGT9Jyt (private to the owner).
- The bank name is still a placeholder: `[BANK NAME]`.

## Staff flow (approved)

Scan QR → log in (Staff ID + PIN) → see initials, name, Staff ID, unit → tap **Clock In** or **Clock Out** (the system decides which) → confirmation → **automatic logout after about 5 seconds**.

## Agreed rules

1. **Database:** PostgreSQL runs inside the project for development and testing. In production, point `DATABASE_URL` at the bank's PostgreSQL server.
2. **Late rule:** clock-in before 10:00 AM is Present; 10:00 AM or later is Late. This is the only rule that affects status, and it can be changed in settings.
3. **Hours:** staff can clock in early and clock out late. 08:00–17:00 are reference hours only. Clock-out is allowed until 11:59 PM, and actual hours worked are recorded.
4. **Statuses:**
   - Approved leave = **On Leave**.
   - No clock-in and no approved leave = **Absent** (shown as "Not Recorded" until the closing report).
   - Public holidays = **Holiday** for everyone: not counted as absent, and no emails. The admin keeps the holiday list.
5. **PINs:** everyone has their own PIN. Demo accounts share a test PIN (`123456`). In real use the admin issues a temporary PIN and the person must change it at first login.
6. **Photos:** left out of version 1. Show initials instead. The database keeps an empty photo field so photos can be added later.
7. **Unit heads** clock in and out like other staff, and see only their own unit.
8. **Overall bosses** receive the emails only (no login for now).
9. **Emails:**
   - Morning report at **10:30 AM** and closing report at **9:30 PM**, Monday to Friday. Both times can be changed.
   - They go to the unit head and the bosses, per unit, whether or not the unit head has clocked in.
   - The closing email attaches **Excel and PDF**.
   - Never send the same report twice. If sending fails, retry 3 times, 5 minutes apart.
   - Delivery log with a Resend button.
   - If the server was off at send time, send the missed report when it comes back (same day only).
   - No emails on weekends or holidays.
   - Until bank IT supplies the email (SMTP) settings, emails are saved for preview instead of being sent.

## Working agreement

- Explain things in plain, simple language.
- Confirm before starting each major step.
- Don't touch the separate Okponglo traffic project.

## Build steps

1. Database setup + demo staff ✅ done (12 Dec 2026)
2. Login, sessions and roles ✅ done (12 Dec 2026)
3. Clock-in/out rules ✅ done (12 Dec 2026)
4. Staff screens ✅ done (13 Dec 2026)
5. Admin and unit-head dashboards ✅ done (13 Dec 2026)
6. Reports and Excel/PDF exports ✅ done (13 Dec 2026)
7. Scheduled emails ✅ done (13 Dec 2026)
8. Security activity and audit log ✅ done (13 Dec 2026)
9. Automated tests ✅ done (13 Dec 2026)
10. README and user guides ✅ done (13 Dec 2026)

## Step 1: what was built

- **Built-in database:** the project runs its own PostgreSQL 18 (npm package `embedded-postgres`) on port 5433. Its files are in `backend/.pgdata/`. Settings are in `backend/.env` (copied from `.env.example`).
- **Tables** (`backend/prisma/schema.prisma`): Unit, Staff (login field `staffNumber` = "Staff ID"; PIN stored only as a bcrypt hash; empty `photoUrl` for later), ReportRecipient (bosses), AttendanceRecord (one per person per day), Leave, Holiday, Settings (one row: late time 10:00, emails 10:30 / 21:30, Mon–Fri, time zone Africa/Accra, bank name placeholder). Sessions, email log and audit log tables come in their own steps.
- **Demo data** (`backend/prisma/seed.ts`), safe to re-run. Re-running resets the demo PINs to 123456:

  | Staff ID | Name | Role | Unit |
  |---|---|---|---|
  | ADM001 | System Admin | Admin | all units |
  | STF001 | Saad | Unit head | Operations |
  | STF002 | Yaa | Staff | Operations |
  | STF003 | Benedicta | Staff | Operations |
  | STF004 | Gabby | Unit head | Customer Service |
  | STF005 | Kabutey | Staff | Customer Service |

  Bosses: boss.one@example.com, boss.two@example.com (all units). Holidays: 25 Dec, 26 Dec, 1 Jan.
- **Commands** (run inside `backend/`):
  - `npm run db:setup`: create or update the tables, load the demo data, then print everything
  - `npm run db:show`: print what is in the database
  - `npm run db:start` / `npm run db:stop`: keep the database running while working, or stop it
  - `npm run db:reset`: wipe everything and start again (development only)
- **Known:** `npm audit` reports 4 warnings in Prisma's own internal tools (`effect`, `deepmerge-ts`). The fix means upgrading to Prisma 7, a big change. Leave this until later.

## Step 2: what was built

- **Web server** (`backend/src/`): Express 5 + TypeScript on port 4000. Run it with `npm run dev` (restarts when the code changes) or `npm start`. It starts the built-in database itself if that isn't already running.
- **Login:** `POST /api/auth/login` takes a Staff ID (any upper/lower case) and a PIN. It sets a secure cookie holding a random pass; the database keeps only a SHA-256 hash of that pass (Session table). Also `POST /api/auth/logout`, `GET /api/auth/me`, and `POST /api/auth/change-pin`.
- **Rules chosen in step 2** (accepted by the owner "for now" on 12 Dec 2026; all can be changed in `.env`):
  - Staff passes last 15 minutes. Unit-head and admin passes last up to 12 hours, but end after 30 minutes without use.
  - 5 wrong PINs lock the account for 15 minutes. An admin PIN reset also unlocks it.
  - PINs are exactly 6 digits, not all one digit, and not a sequence such as 123456 or 654321.
  - A wrong Staff ID and a wrong PIN get the same message, so nobody can find out which IDs exist.
  - Up to 200 login attempts per 15 minutes from one network address (generous, because the whole office shares one Wi-Fi address).
- **Temporary PINs:** `POST /api/staff/:id/reset-pin` (admin only) makes a random temporary PIN, shown once. It logs the person out everywhere and unlocks the account. With a temporary PIN, the person can do nothing except choose a new PIN.
- **Who sees what:** `GET /api/staff` lets the admin see everyone and a unit head see their own unit; staff get "no access". `GET /api/staff/:id` lets staff see only themselves. The shared checks are `canSeeStaff` and `canSeeUnit` in `src/auth/middleware.ts`; later steps reuse them.
- **Tested:** 41 checks passed (logins, wrong PINs, lockout, PIN reset and change, the access rules, logout, forged passes), plus pass expiry. Test PINs were reset to 123456 afterwards.

## Step 3: what was built

- **Rules** are in `backend/src/clock/service.ts`. Times use the bank's local time zone (Settings.timezone), never the server's clock.
- `GET /api/clock` returns today's state and which button to show (`nextAction`): `CLOCK_IN`, `CLOCK_OUT`, `DONE` (already in and out today) or `CLOCK_OUT_CLOSED` (past the cut-off). It also returns the person's initials, name, Staff ID and unit, plus a `notice` for a holiday, leave or non-working day.
- `POST /api/clock { expected }` records the time, then **logs the person out straight away**. The reply carries the confirmation message and `autoLogoutSeconds` (5) for the screen. If `expected` no longer matches (a double tap, or a second phone), nothing changes and the person gets a plain explanation.
- Clock-in before the late time (10:00) = Present; at 10:00 or later = Late. Clock-out is allowed up to the cut-off (23:59), and minutes worked are recorded. A new day starts at midnight.
- If a day was already marked Absent or On Leave and the person then clocks in, the record becomes Present or Late.
- The database allows only one record per person per day, so two taps at the same moment can't create two.
- **Decided (owner, 12 Dec 2026):** clocking in stays **allowed** on holidays, weekends and leave days. A notice is shown, and the late rule still applies.
- **Open, to come back to:** whether the admin can clock in. See "Open questions" below.
- **For step 4:** ask "Are you sure?" when someone clocks out within a few minutes of clocking in.
- **Tested:** 24 rule checks at fixed times (Present/Late at 09:59 and 10:00, double taps, the 23:59 cut-off, a custom cut-off, midnight rollover, Absent then a late clock-in, holiday, weekend and leave notices, time zones), plus a full login → clock in → auto-logout → clock out run through the server. Test records were deleted afterwards.

## Open questions (to come back to)

Things the owner wants to revisit later. Raise them at a natural point, such as when building the related step or before going live.

1. **Can the admin clock in?** (raised 12 Dec 2026, step 3) Right now the admin account is treated as a system account and can't clock in or out. If the real admin is also a staff member who must clock in, the options are: (a) give them a separate staff account, as it works today; or (b) let admin accounts clock in too, which means giving the admin a unit. The owner wasn't sure yet. Raised again at the end of step 5 (13 Dec 2026). Ask again when setting up real staff.
2. **Login rules from step 2** (accepted "for now"): staff sessions of 15 minutes, manager sessions of 12 hours with a 30-minute idle limit, a 15-minute lock after 5 wrong PINs, and PINs of exactly 6 digits with no repeats or sequences. Revisit them before going live.
3. ~~**Fixing a wrong record**~~ Done in step 8: the admin can correct records (reason required, logged).
4. **Email settings from the bank's IT team** (step 7). Needed to send real emails: SMTP server, port, username, password and the "from" address. They go in `backend/.env` (see `.env.example`), not on a screen, because they include a password. Until then the system is in preview mode.
5. **How long to keep the activity log** (step 8). Right now, forever.
6. **Before going live** (added at step 10): the real bank name (shown as [BANK NAME] now), the real departments and staff, 2027 public holidays, the bosses' email addresses, and the bank's IT team installing it (see `docs/it-handover.md`). Then print the QR code from the real address.

## Step 4: what was built

- **How to run it:** in the main folder, run `npm run dev`. This starts the database, the server (port 4000) and the screens (port 5173) together. Open http://localhost:5173. To try it on a phone on the same Wi-Fi, open `http://<this computer's address>:5173`. The screens tool prints the address when it starts ("Network:"). Press Ctrl+C to stop everything. First time on a new computer: `npm run setup`.
  - The single command uses `concurrently --raw`. In its normal (labelled) mode the built-in database hangs on startup on Windows, so don't remove `--raw`.
- **Screens** (`frontend/`, React 19 + TypeScript + Tailwind 4 + Vite 6). Vite 6 rather than 8, because this computer has Node 20.15 and Vite 8 needs 20.19 or later. Built to match the approved mockups (Main, Clock, ClockOut, Done, OutDone):
  - **Login:** Staff ID + PIN, and the bank name from Settings. Wrong-PIN and locked messages appear in a red box.
  - **Choose your own PIN:** shown after logging in with a temporary PIN. Asks for the PIN twice and gives a plain message when the two don't match or the PIN is too easy.
  - **Clock page:** initials, name, Staff ID and unit; a live clock in the bank's time zone; a status badge; a notice for holidays, leave and weekends; one big button (Clock In in amber, Clock Out in dark gray); time tiles; and "Recent days" (the last 5 days before today).
  - When there's nothing left to do today, the button is replaced by "You're done for today" or "Clock-out closed".
  - **"Are you sure?"** appears when someone clocks out within 10 minutes of clocking in.
  - **Confirmation pages** (clocked in / clocked out) count down from 5, then return to the login page. "Log out now" goes back straight away. The server has already logged the person out at this point.
  - If a login runs out while the clock page is open, the next tap goes back to the login page with "For your security you were logged out".
  - **Admin:** a placeholder page until step 5. **Unit heads** get the normal clock page; their dashboard comes in step 5.
- **Server additions:** `GET /api/public/info` (bank name; nothing private). `GET /api/clock` now also returns `recent`, `timezone`, `minutesSinceClockIn` and `clockOutCutoff`. The clock reply now includes `date` and `clockIn`.
- **Fix:** if the database was stopped abruptly, it could refuse to start (its leftover "running" marker pointed at a process number Windows had reused). Startup now removes the marker when nothing is answering on the database port.
- **Left out on purpose:** the mockup's "See all" link beside Recent days. There's no full-history page for staff yet.
- **Tested** in Chrome at phone size (390×844) and computer size, start to finish: login, wrong PIN, clock in, countdown back to login, clock out, the "Are you sure?" question (both answers), done for today, the temporary PIN → choose PIN flow (mismatch and weak PIN refused), the admin placeholder, and an expired login. Test records were deleted and demo PINs reset afterwards.

## Step 5: what was built

- **Where:** open http://localhost:5173/admin. The admin goes there automatically after logging in. Unit heads land on their clock page, which has a "My unit's dashboard" link; the dashboard menu has a "Clock in / out" link back. Staff who try /admin are sent back to the clock page. Someone who isn't logged in is sent to the login page and returned to the dashboard afterwards.
- **Pages** (`frontend/src/manager/`), styled like the approved Admin mockup (dark side menu on a computer; a "Menu" button on a phone):
  - **Dashboard:** today's numbers (total, present, late, not recorded or absent, on leave, clocked out), a chart of the last 10 working days, recent clock-ins, the report times, and a searchable staff table. A date picker shows any past day; this replaces the mockup's separate "Attendance Records" page. The admin can filter by department. Unit heads only ever see their own unit.
  - **Staff Members** (admin): add, edit, switch off (past attendance is kept), reset PIN (the temporary PIN is shown once, big), and unlock after wrong PINs. Unit heads see a read-only "My unit" list.
  - **Departments** (admin): add, rename, delete. A department that still has staff can't be deleted.
  - **Leave & Holidays:** the admin adds or removes approved leave and public holidays. Unit heads can view them.
  - **QR Code** (admin): a printable code that opens the clock-in page. It warns not to print while the system runs only on this computer (localhost), because phones can't open that address.
  - **Settings** (admin): bank name, time zone, late time, office hours, last clock-out, working days, report times, and how long the confirmation shows. Times that don't make sense are refused with a plain message.
- **Server additions:** `/api/dashboard`, `/api/units`, `/api/leave`, `/api/holidays`, `/api/settings`, plus add/edit/reset-PIN/unlock on `/api/staff`. The admin can't switch off or demote their own account, and there is always at least one active admin.
- **Not in this step** (later steps): exports (step 6), email recipients and email settings (step 7), security and audit pages (step 8).
- **Tested:** 52 server checks, and 21 browser checks in Chrome covering the admin on a computer and a phone, a unit head on a phone, staff blocked from /admin, and a logged-out visit. Test data was removed and the demo PINs reset afterwards.

## Step 6: what was built

- **Reports page** (`/admin/reports`, for the admin and unit heads): choose This week, Last week, This month, Last month, or your own dates (at most one year). The admin can pick one department; a unit head always gets their own unit.
  - Shows totals (working days, days present, late, absent, attendance %) and one line per person: present, late, absent, on leave, attendance %, hours worked, average arrival time.
  - Select a name to see that person's day-by-day list.
- **Attendance % rule** (my choice, not in the brief; easy to change): days present or late ÷ (present + late + absent) on working days. Leave, public holidays and weekends don't count against anyone. A day still in progress (today before the closing report) isn't counted yet. Clocking in on a weekend or holiday shows as an "extra day".
- **Downloads:**
  - **Excel:** a "Summary" sheet (one row per person, with totals) and a "Daily detail" sheet (one row per person per day, with coloured statuses). Quiet weekends are left out of the detail.
  - **PDF** (landscape A4, amber and gray): for one day, everyone's status and times, which is the closing-report layout step 7 will attach to emails; for a longer period, the summary table. Page numbers in the footer.
  - File names look like `attendance-operations-2026-12-01-to-2026-12-31.xlsx`.
- **Server:** `GET /api/reports`, `/api/reports/excel` and `/api/reports/pdf`, each with `?from=&to=&unitId=`. The code is in `backend/src/reports/` (`range.ts` works out the numbers with the same rules as the dashboard; `excel.ts` and `pdf.ts` make the files).
- **Also fixed:** a pop-up with no form in it now closes with Escape. Someone who opens a dashboard link while logged out now returns to that same page after logging in, not just the dashboard.
- **Security warnings:** the Excel tool (exceljs) brings in parts with known warnings (unzipper, uuid, glob). They only matter when *reading* zip or Excel files from outside, which this system never does; it only creates files. Recheck before going live.
- **Tested:** checked with two weeks of pretend attendance; every number matched hand calculations (e.g. Yaa 7 present, 1 late, 1 absent = 88.9%). Unit heads can't see other units, staff get "not allowed", and wrong dates get plain messages. The files were opened and checked. Browser checks passed for the admin on a computer and a unit head on a phone, and all the step 5 browser checks were rerun and still pass. The pretend data was deleted afterwards.

## Step 7: what was built

- **When:** every minute the server checks the time in the bank's time zone. On working days (Settings → working days, never on public holidays) each department gets:
  - a **morning report** at 10:30 AM: who's in, who's late, who's "not in yet", who's on leave;
  - a **closing report** at 9:30 PM: the full day with clock-out times and hours, absent people marked, and the **Excel and PDF attached** (the step 6 one-day files).
- **Who gets it:** the department's unit head(s), if they have an email address, plus the bosses. Bosses are added on the new **Emails** page (admin only) and get either every department's reports or just one department's.
- **Rules kept:**
  - **Never twice:** each report (morning/closing × department × day) has one row in the delivery log, created before sending; the database refuses a second one.
  - **Retries:** if sending fails, it tries again 5 minutes later, 3 more times (4 tries in all), then stops and shows "Gave up. Press Resend".
  - **Missed reports:** if the server was off, the report goes out when it comes back, the same day only. A morning report missed until after closing time is skipped, because it would be out of date.
  - **No emails** on weekends or public holidays.
  - **No recipients:** the report is logged as "Not sent", with the reason.
- **Preview mode** (now, because there are no SMTP settings yet): instead of sending, each email is saved in `backend/.email-preview/<date>/`: an `.html` file to open in a browser, the full `.eml` email, and the Excel/PDF attachments. The log shows these as "Saved (preview)".
- **Emails page** (`/admin/emails`): preview-mode notice, the schedule, a "See what a report looks like" button (today's report for a department, nothing sent), recipients (add/remove bosses, and what each department's report goes to, with warnings for missing unit-head emails), and the **delivery log** (last 14 days) with View and **Resend**. Resend sends the report with the current information.
- **Code:** `backend/src/email/` (`transport.ts` sends or saves; `content.ts` writes the emails; `scheduler.ts` handles timing, the never-twice rule and retries) and `backend/src/routes/emails.ts`. New database table `EmailReport` (migration `email_reports`).
- **Tested:** 22 checks with pretend times (Mon 14 to Wed 16 Dec 2026): nothing before 10:30; one report per department at 10:30; never sent twice; the right recipients; a missed closing report sent when the server came back; a stale morning report skipped; weekend and Christmas skipped; yesterday's reports not sent today; email server down → 4 tries 5 minutes apart, then stop; Resend works; no recipients → "Not sent". Browser checks of the Emails page passed (view, sample, add/remove boss, duplicate refused, resend), unit heads are blocked, and the step 5 checks still pass. Test data and preview files were deleted.

## Step 8: what was built

- **Activity log** (database table `AuditLog`; rows are only ever added). One plain-language line per event, with who did it, when, the network address and the device:
  - **Logins and PINs:** logins, logouts, wrong PINs ("Wrong PIN for Yaa (2 of 5)"), lockouts, tries while locked, unknown Staff IDs, PIN changes, PIN resets, unlocks.
    - A wrong PIN is recorded as "Someone using X's Staff ID", not as X, because it may not be them.
    - If what was typed as a Staff ID looks like a PIN (4–8 digits), it is hidden. **PINs are never recorded.**
  - **Clock in/out:** each clock-in and clock-out.
  - **Admin changes:** staff added or changed (with before → after, e.g. "Email: old → new"), accounts switched off or on, departments, leave, holidays, settings (before → after), record corrections.
  - **Emails:** resends, recipients added or removed, and a report that gave up after 4 tries.
- **Activity page** (`/admin/activity`, admin only): warning cards (failed logins today, unknown Staff IDs today, locks this week, who's locked right now with a link to unlock), filters (dates, kind, search by name, Staff ID or network address), details showing before → after, and "Show older" (100 at a time).
- **Correcting a record** (open question 3): on the dashboard the admin picks a day and presses **Correct** on a person. They set the clock-in and clock-out times, or tick "Didn't come in". A **reason is required**. On time or late is worked out again from the new clock-in time.
  - Refused: future days, times later than now, clock-out before clock-in, and "nothing changed". Unit heads can't correct.
  - The record shows "Corrected by admin: reason" on the dashboard, in the report's day list and in the Excel "Daily detail" notes, and the change goes in the activity log.
- **Important fix: character set.** The built-in database had been created with an old Windows character set (WIN1252), which can't store letters such as Ɛ, Ɔ or Ŋ (used in Ghanaian names), or "→". It's now always created as UTF-8, and the server **refuses to start** on any database that isn't UTF-8, with a plain explanation. This includes the bank's database, so bank IT must create theirs with `ENCODING 'UTF8'`. The old database (demo data only) was rebuilt.
- **Not decided:** how long to keep the activity log. Right now, forever.
- **Tested:** 45 server checks (every kind of event logged, no PIN anywhere in the log, PIN-like IDs hidden, before → after recorded, filters and search, every correction rule, only the admin can see or correct). Browser checks of the correction pop-up, the Activity page on a computer and a phone, and a lock showing up live. The step 5 browser checks still pass. Test data was removed.

## Step 9: what was built

- **One command runs every check:** `npm test` in the main folder (about a minute). It ends with "Tests 100 passed" for the server and "Tests 5 passed" for the screens. Anything red means something broke.
  - Server checks are in `backend/test/` (vitest + supertest); screen-helper checks are in `frontend/src/format.test.ts`.
- **What's covered (105 checks):**
  - **Clock rules:** 9:59:59 is Present and 10:00 is Late; the late time follows Settings; no double clock-in, even from two taps at the same moment; clocking in on a holiday is allowed with a notice; you can't clock out first; hours worked; the clock-out cut-off; midnight starts a new day.
  - **Times, PINs:** bank time zone conversions, PIN rules, temporary PINs, PIN scrambling.
  - **Reports:** Not recorded → Absent at the closing report; leave, holiday and weekend days; the step 6 hand-worked numbers (Yaa 88.9%); a real Excel file and PDF.
  - **Emails:** nothing before 10:30, never twice, the right people, attachments on the closing report, weekends and holidays, missed reports, retries then give up, Resend.
  - **Login and access:** same message for wrong PIN and unknown ID, lock after 5 tries, temporary PIN must be changed, logout, every admin page refused to staff and unit heads, unit heads see only their department.
  - **Admin changes:** Ghanaian names stored exactly, duplicate rules, corrections, the activity log (and that no PIN ever appears in it), downloads.
  - **Screens:** 12-hour times, dates that never shift a day, the bank's clock rather than the phone's.
- **Safety:** the checks use their own database, `uams_test`; the real data is never touched. The name must end in `_test`, so a mistake can't point the checks at real data. Setting up the test database only ever adds tables, never deletes any.
  - It works whether or not the database is already running (`npm run dev` open or not).
- **Proof the checks work:** I broke the 10:00 rule on purpose and the clock check failed straight away; the rule was then put back.
- **Fixed along the way:** a wrong weekday in a code note ("Thu 11 Dec" → Fri). One test expected "refused" where the system rightly says "not found" for someone in another department (so nobody can tell whether a person exists there).

## Step 10: what was built

- **Guides:**
  - `README.md`: the front page: what the system does, how to try it, demo accounts, commands, folders.
  - `docs/staff-guide.md`: one printable page for staff.
  - `docs/manager-guide.md`: unit heads and the admin; every page explained.
  - `docs/it-handover.md`: for the bank's IT team: requirements, install, run, update, backups, security.
- **Made ready for a real server** (needed so the IT handover is true):
  - The server now also hands out the finished screens, so everything is **one program on one address**. Run `npm run build` then `npm start` (port 4000). `npm run dev` is unchanged for trying things out.
  - **New command `npm --prefix backend run create-admin -- ADM001 "Full Name" [email]`:** creates the first admin on a fresh install and prints a one-time temporary PIN. Run it again to give a locked-out admin a new PIN. Every use is logged.
  - **The demo people can never be loaded on the real server.** With `NODE_ENV=production`, the demo data is refused, `db:setup` only updates the tables, and `db:reset` is refused.
  - On the real (https) server browsers are told to use https only. On a test computer that rule is off, so testing from a phone over plain Wi-Fi still works.
- **Tested:** the staff and admin browser checks against the one-program setup, every create-admin case (bad input, clash with a staff member, new admin who must choose a PIN, PIN reissued and old login ended), the production setup and reset refusals, and all 105 automated checks. Test data was removed.
