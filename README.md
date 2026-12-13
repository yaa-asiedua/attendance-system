# Unit Attendance Management System (UAMS)

A simple attendance system for a bank department. Staff scan a QR code at the entrance, log in on their phone with their Staff ID and PIN, and tap **Clock In** in the morning and **Clock Out** when they leave. Unit heads and the bosses receive a morning report and a closing report by email every working day.

## Which guide do I need?

| You are… | Read |
|---|---|
| A member of staff | [Staff guide](docs/staff-guide.md): how to clock in and out (one page) |
| A unit head or the admin | [Guide for unit heads and the admin](docs/manager-guide.md) |
| The bank's IT team, installing it | [IT handover](docs/it-handover.md) |
| Trying it out on this computer | The rest of this page |

## What it does

- **Clock in and out** on a phone. Before 10:00 AM counts as **Present**, from 10:00 AM as **Late**. People can clock out until 11:59 PM. Each person is logged out straight after clocking in or out.
- **Dashboard** for the admin (every department) and for unit heads (their own department only): who is in, who is late, and who hasn't come in yet.
- **Reports** for any week, month or chosen dates, downloadable as **Excel** or **PDF**.
- **Emails** at 10:30 AM (morning report) and 9:30 PM (closing report, with Excel and PDF attached), Monday to Friday, skipping public holidays.
- **Leave and public holidays.** People on approved leave, and everyone on a public holiday, are never marked absent.
- **Record corrections** by the admin, with a reason, for example when someone forgets to clock out.
- **Activity log:** a record of logins, wrong PINs, clock-ins and every change made by the admin. PINs are never recorded.

## Trying it on this computer

You need **Node.js 20** or newer: download the "LTS" version from nodejs.org. Nothing else needs installing: the project brings its own small database.

**The first time only**, open a terminal in this folder (in VS Code: menu **Terminal → New Terminal**), then type:

```
npm install
npm run setup
```

This installs everything, creates the database, and adds the demo people below.

**Every time you want to use it:**

```
npm run dev
```

Then open **http://localhost:5173** in your browser. To stop, click in the terminal and press **Ctrl+C**.

### Demo accounts

All use the test PIN **123456**.

| Staff ID | Name | Role | Department |
|---|---|---|---|
| ADM001 | System Admin | Admin | all |
| STF001 | Saad | Unit head | Operations |
| STF002 | Yaa | Staff | Operations |
| STF003 | Benedicta | Staff | Operations |
| STF004 | Gabby | Unit head | Customer Service |
| STF005 | Kabutey | Staff | Customer Service |

The admin and unit heads land on the dashboard at **http://localhost:5173/admin**. Unit heads clock in like everyone else and also see a "My unit's dashboard" link.

### Trying it on a phone

The phone must be on the same Wi-Fi as this computer. In the terminal running `npm run dev`, Vite prints a line like `Network: http://192.168.1.23:5173/`. Type that address into the phone's browser.

### Emails while testing

Until the bank's email settings are added, emails are **not sent**. They are saved in the `backend/.email-preview` folder instead, and the admin can read them on the **Emails** page. This only happens while the system is running, so `npm run dev` must be open at 10:30 AM or 9:30 PM.

## Online demo (for showing clients)

`render.yaml` sets up a free online copy on [Render](https://render.com): in Render choose **New → Blueprint** and pick this GitHub repository. It loads the demo accounts (PIN 123456), so share the link only with the people meant to try it. On the free plan the site sleeps when unused (the first visit then takes about a minute), and the free database is deleted after 30 days. This is for demos only; the bank's real installation is described in the [IT handover](docs/it-handover.md).

## Useful commands

Type these in a terminal in this folder.

| Command | What it does |
|---|---|
| `npm run dev` | Starts everything for trying it out. Screens change as soon as the code changes. |
| `npm test` | Runs the 105 automated checks (about a minute). They use their own database and never touch the real data. |
| `npm run build` then `npm start` | Runs it the way the real server will: one program on **http://localhost:4000**. |
| `npm --prefix backend run db:show` | Prints the departments, staff, bosses, holidays and settings in the database. |
| `npm --prefix backend run db:setup` | Brings the database up to date and resets the demo people and their PINs to 123456. Nothing else is deleted. |

## Folders

| Folder or file | What's in it |
|---|---|
| `frontend/` | The screens (React, TypeScript, Tailwind). |
| `backend/` | The server: rules, database, reports and emails (Node.js, Express, TypeScript, Prisma, PostgreSQL). |
| `backend/.env` | This computer's settings (database address, email server). Copied from `backend/.env.example`. Never share it: it can contain passwords. |
| `backend/test/` | The automated checks. |
| `docs/` | The guides. |
| `PROJECT-NOTES.md` | Every rule agreed while building the system, and the questions still open. |
