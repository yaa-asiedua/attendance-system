# Guide for unit heads and the admin

Log in with your Staff ID and PIN, the same way as everyone else.

- **The admin** goes straight to the dashboard and can see and change everything.
- **Unit heads** first see their own Clock In / Clock Out page, because they clock in like everyone else. A **"My unit's dashboard"** link opens their dashboard. Unit heads see **only their own department** and can look but not change anything.

For security, you are logged out after **30 minutes without using the system**, and after **12 hours** at most.

## What the statuses mean

| Status | Meaning |
|---|---|
| **Present** | Clocked in before the late time (10:00 AM). |
| **Late** | Clocked in at or after the late time. |
| **Clocked out** | Came in and has left. Hours worked are shown. |
| **Not recorded** | Hasn't clocked in yet today. It changes to **Absent** at the closing report (9:30 PM). |
| **Absent** | Didn't clock in on a working day. |
| **On leave** | Approved leave that day. Never counts against them. |
| **Holiday** | A public holiday. Nobody is marked absent. |

Weekends are not working days, so nobody is marked absent at weekends either.

## The pages

The menu on the left (on a phone, tap the menu button at the top) has these pages. Unit heads see Dashboard, My unit, Reports, and Leave & Holidays.

### Dashboard

Today at a glance: how many people are in, late, or not in yet; a chart of the last 10 working days; and one line per person.

- Choose another **day** to look back. Filter by **department** (admin only) or **status**, or search by name.
- **Correct** (admin only) fixes a wrong record, for example someone who forgot to clock out, or clocked in by mistake. Enter the right clock-in and clock-out times, or tick "Didn't come in", and **give a reason**. The system works out on time or late again. The record then shows "Corrected by admin" with your reason, in reports and in Excel, and the change is written to the activity log.

### Staff Members (unit heads: My unit)

The list of people and the state of each account:

- **Active**: has logged in and chosen their own PIN.
- **Waiting for first login**: still has a temporary PIN.
- **Locked (wrong PINs)**: 5 wrong PINs in a row. It unlocks on its own after 15 minutes.
- **Switched off**: has left. They can't log in, but their past attendance is kept.

Admin only:
- **Add staff member**: Staff ID, full name, email (optional, but needed if they are a unit head who should receive the reports), role and department. After saving, a **temporary PIN** is shown **once**. Give it to the person; they choose their own PIN at their first login.
- **Edit**: change details, department or role, or switch the account off when someone leaves.
- **Reset PIN**: gives a new temporary PIN to someone who forgot theirs.
- **Unlock**: lets a locked person try again straight away.

You can't change your own role or switch off your own account, so the system always keeps at least one admin.

### Departments (admin only)

Add or rename departments. A department can only be deleted once nobody is in it.

### Reports

Pick a period: **This week**, **Last week**, **This month**, **Last month**, or **Choose dates**. The admin can also choose one department.

- At the top are the totals: working days, present, late, absent, and attendance %.
- Below is one line per person, with days present, late, absent and on leave, attendance %, total hours worked, and average arrival time. **Click a name** to see that person's days one by one.
- **Excel** and **PDF** download the report.

**Attendance %** is the days someone came in (on time or late) divided by the working days they were expected. Leave, holidays and weekends never count against anyone.

### Leave & Holidays

- **Leave** (admin adds it): choose the person, the first and last day, and a reason if you like. On those days they show as **On leave** instead of Absent.
- **Public holidays** (admin adds them): one list per year. Remember to add the next year's holidays before January.

### Emails (admin only)

The morning report goes out at **10:30 AM**: who's in, who's late, who isn't in yet, and who's on leave. The closing report goes out at **9:30 PM**: the full day, with Excel and PDF attached. Both go out Monday to Friday, skipping public holidays. There is one email per department.

- **Who receives them:** each department's unit head (if they have an email address), plus the **bosses and others** you add here. A boss can get every department's reports or just one department's.
- **See what a report looks like** shows today's report for any department, without sending it.
- **The log** shows every report from the last 14 days and whether it was sent. **View** opens it, and **Resend** sends it again with the attendance as it is now.
- If sending fails, the system tries again 3 more times, 5 minutes apart. After that it shows **"Gave up"**; press **Resend** once the problem is fixed.

Until the bank's IT team adds the email settings, the page says **Preview mode**. Reports are saved but not sent.

### Activity (admin only)

A record of everything important: logins and logouts, wrong PINs and lockouts, clock-ins and clock-outs, every change made by the admin, and resent emails. Nobody can edit or delete it.

- The cards at the top warn about **failed logins today**, **unknown Staff IDs** being tried, **lockouts this week**, and **who is locked right now** (with a link to unlock them).
- Filter by dates or kind, or search by a name, Staff ID or network address.
- A wrong PIN is shown as "Someone using Yaa's Staff ID", because it may not be Yaa. **PINs are never recorded.**

### QR Code (admin only)

The code staff scan to open the clock-in page. Open this page **on the bank's real address** (not on a test computer), press **Print**, and put it up near the entrance. If the page says **"Don't print this one yet"**, you are on a test computer and phones won't be able to open the code.

### Settings (admin only)

| Setting | What it changes |
|---|---|
| Bank name | Shown on the login page and in the reports. |
| Time zone | The bank's local time, used for every time in the system. |
| Late from | Clocking in at or after this time counts as Late (10:00 AM). |
| Office opens / closes | For reference in the reports. |
| Last clock-out | People can't clock out after this time (11:59 PM). |
| Working days | The days people are expected in and reports are sent (Monday to Friday). |
| Morning report / Closing report | When the two emails go out (10:30 AM and 9:30 PM). |
| Confirmation screen (seconds) | How long "You're clocked in" stays on screen before logging out (5). |

If a setting doesn't make sense, for example a closing report earlier than the morning one, the page says so and doesn't save it.

## Good to know

- **The admin account can't clock in.** If the admin also needs to clock in as a member of staff, give them a second, normal staff account.
- Reports only go out while the system is running. On the bank's server it should always be running.
