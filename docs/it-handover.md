# UAMS: handover for the bank's IT team

This covers installing, running and maintaining the Unit Attendance Management System on a bank server. For what the system does, see the [README](../README.md). The rules it implements are in [PROJECT-NOTES.md](../PROJECT-NOTES.md).

## Overview

- **One Node.js process** serves both the API (`/api/...`) and the built single-page app (React), on one port (default **4000**). The email schedule runs inside the same process.
- **PostgreSQL** holds all data. Prisma manages the tables, and the changes are in `backend/prisma/migrations/`.
- **SMTP** sends two reports per department each working day.
- Staff reach it from their phones by scanning a QR code that points at the site's address. It needs **HTTPS**: the login cookie is HTTPS-only in production.

| Part | Technology |
|---|---|
| Server | Node.js 20 LTS or newer (developed on 20.15), Express 5, TypeScript run with `tsx` |
| Database | PostgreSQL (developed and tested on 18), through Prisma 6 |
| Screens | React 19, Vite 6, Tailwind 4, built to static files in `frontend/dist` |
| Email | nodemailer over SMTP |
| Tests | vitest + supertest (`npm test`, 105 checks) |

## Requirements

1. **A server** (Windows or Linux) with Node.js 20 LTS or newer, reachable from staff phones. That usually means the office Wi-Fi or the bank's network. If staff should be able to clock in from mobile data, it must be reachable from the internet as well.
2. **HTTPS in front of it**, from a reverse proxy or load balancer (IIS, nginx, F5 or similar), forwarding to the app's port. Set `TRUST_PROXY=1` (the number of proxies) so the real client address is used for logging and rate limits.
3. **PostgreSQL, with a UTF-8 database.** This is required: names such as "Ɔsei" or "Kwabɛna" can't be stored otherwise, and the server **refuses to start** on a non-UTF-8 database. For example:
   ```sql
   CREATE ROLE uams LOGIN PASSWORD '…';
   CREATE DATABASE uams OWNER uams ENCODING 'UTF8' TEMPLATE template0;
   ```
   The `uams` role needs to create and change tables in its database, for the migrations.
4. **An SMTP account** that can send to the unit heads' and managers' addresses: host, port, user, password, and a From address.
5. **Correct server time** (NTP). The bank's time zone is a setting in the app (Africa/Accra by default), so the server's own time zone doesn't matter. Its clock must still be right.

## Installing

Copy the project folder to the server **without** these: `node_modules/` (all of them), `backend/.pgdata/` (the development database), `backend/.env`, `backend/.email-preview/` and `frontend/dist/`.

From the project's main folder:

```sh
npm --prefix backend ci
npm --prefix frontend ci
npm run build                 # builds the screens into frontend/dist
```

`backend ci` also installs the development tools (`tsx`, `prisma`, and an embedded PostgreSQL used only for development). They are needed: the server runs through `tsx`, and migrations use `prisma`. The embedded database stays switched off by the settings below.

Create `backend/.env` from `backend/.env.example` and set at least:

```ini
NODE_ENV=production
DATABASE_URL="postgresql://uams:<password>@<db-host>:5432/uams"
USE_EMBEDDED_DB=false
PORT=4000
TRUST_PROXY=1

SMTP_HOST=smtp.yourbank.example
SMTP_PORT=587
SMTP_SECURE=false            # true only for port 465
SMTP_USER=…
SMTP_PASS=…
EMAIL_FROM="Unit Attendance <attendance@yourbank.example>"
```

`NODE_ENV=production` makes the login cookie HTTPS-only, and it stops the demo accounts (which all share a known PIN) from ever being loaded. Keep `.env` readable only by the service account: it contains the database and SMTP passwords. The other settings in `.env.example` (login lengths, lockout, retries) have sensible defaults.

Create the tables, then the first admin:

```sh
npm --prefix backend run db:setup
npm --prefix backend run create-admin -- ADM001 "Full Name" admin.email@yourbank.example
```

`db:setup` applies the migrations (`prisma migrate deploy`). In production it never deletes anything and never adds demo data. `create-admin` prints a **one-time temporary PIN**: give it to that person. They choose their own PIN at their first login, then add departments, staff, holidays and email recipients through the screens.

Run `create-admin` again with the same Staff ID if every admin is locked out or has forgotten their PIN: it issues a new temporary PIN and ends their open logins. Every use is written to the activity log.

## Running

```sh
npm start        # from the main folder
```

It prints `UAMS server running at http://localhost:4000` and the email mode (`sending through the bank email server`, or `preview mode` if SMTP isn't set).

- Run it as a **service that starts with the server and restarts if it stops**: a Windows service (for example with NSSM), systemd on Linux, or pm2.
- Run **one copy only**. The email schedule lives in the process; a second copy could send a retried report twice.
- **Health check:** `GET /api/health` returns `{"ok":true}`.
- **Logs** go to standard output and standard error. Failed email attempts are logged there and in the app's activity log.
- If the process is down at report time, the report is sent late when it comes back the same day. A morning report is skipped if it would only go out after the closing time.

Once it is live, the admin opens **QR Code** on the real HTTPS address and prints it for the entrance.

## Updating to a new version

```sh
# stop the service, copy in the new files (keeping backend/.env), then:
npm --prefix backend ci
npm --prefix frontend ci
npm run build
npm --prefix backend run db:setup     # applies any new migrations
# start the service
```

## Backups and data

- Back up the PostgreSQL database daily (for example `pg_dump`). It holds everything: staff, attendance, leave, holidays, settings, the email log and the activity log.
- Nothing else needs backing up. `backend/.env` should be kept somewhere safe, but separately, because it contains passwords.
- **PINs** are stored only as bcrypt hashes. Login sessions are random tokens, stored hashed, and expire. Old sessions are cleaned up hourly.
- The **activity log** is append-only and currently kept forever. How long to keep it is still to be decided with the owner.

## Security notes

- **Login rules:** a PIN is 6 digits, with no repeated or simple sequences. Staff sessions last 15 minutes, and staff are logged out after each clock-in or clock-out. Admin and unit-head sessions last 12 hours at most, ending after 30 minutes idle. An account locks for 15 minutes after 5 wrong PINs. Logins are rate-limited per network address (200 per 15 minutes, generous because an office shares one address). All of these are set in `.env`.
- The same error is given for a wrong PIN and an unknown Staff ID. Access to another department's staff returns "not found", so nobody can probe which accounts exist.
- Security headers (helmet, including a content security policy) are on.
- `npm audit` reports warnings in two packages:
  - in **Prisma's command-line tool**, which only runs migrations;
  - in **exceljs**, through a file-reading path the system never uses, because it only writes Excel files.

  Recheck these before going live and at each update.

## Checking an installation

On a test copy (not production), `npm test` from the main folder runs all 105 checks. They use a separate database whose name must end in `_test`: by default the one in `DATABASE_URL` with `_test` added, or set `TEST_DATABASE_URL`. They never touch the real database.

On the production install itself:
1. `/api/health` answers.
2. The login page shows the bank name.
3. The admin can log in with the temporary PIN and must choose a new one.
4. On the Emails page, **See what a report looks like** works, and the next morning's log shows **Sent**.
