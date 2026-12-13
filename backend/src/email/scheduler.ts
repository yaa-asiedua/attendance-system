// Decides when the morning and closing emails go out, and keeps the delivery log.
//
// Every minute (and once when the server starts) `tick()` checks, in the bank's time zone:
//   - Is today a working day (a report day that isn't a public holiday)? If not, nothing is sent.
//   - Has the morning / closing time passed? Then each unit's report is sent, once.
//     A report missed because the server was off goes out as soon as it's back, the same day only.
//     The morning report is no longer sent once the closing time has passed (it would be out of date).
//   - A report that failed is tried again 5 minutes later, up to 3 more times.
// The database row for (report, unit, day) is created before sending, and can only exist once,
// so the same report is never sent twice, even if two copies of the server were running.
import { Prisma, type EmailKind } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { getSettings } from '../settings.js';
import { dbDate, hhmmToMinutes, localTime } from '../time.js';
import { attendeeWhere } from '../attendance/day.js';
import { buildEmail } from './content.js';
import { deliver, emailConfig, errorText } from './transport.js';
import { audit } from '../audit/log.js';

/** Who gets a unit's reports: its unit heads (with an email address) and the bosses for that unit or for all units. */
export async function recipientsFor(unitId: string): Promise<string[]> {
  const [heads, bosses] = await Promise.all([
    prisma.staff.findMany({ where: { unitId, role: 'UNIT_HEAD', isActive: true, email: { not: null } }, select: { email: true } }),
    prisma.reportRecipient.findMany({ where: { isActive: true, OR: [{ unitId }, { unitId: null }] }, select: { email: true } }),
  ]);
  const all = [...heads.map((h) => h.email!), ...bosses.map((b) => b.email)].map((e) => e.trim().toLowerCase()).filter(Boolean);
  return [...new Set(all)];
}

/** Units that have someone to report on. */
const unitsWithStaff = () => prisma.unit.findMany({ where: { staff: { some: attendeeWhere() } }, orderBy: { name: 'asc' } });

/** Builds and sends one logged report, recording the result. Never throws. */
export async function attempt(id: string, now = new Date()) {
  const row = await prisma.emailReport.findUnique({ where: { id }, include: { unit: true } });
  if (!row) return;
  const ymd = row.workDate.toISOString().slice(0, 10);
  const attempts = row.attempts + 1;
  try {
    const to = await recipientsFor(row.unitId);
    if (to.length === 0) {
      await prisma.emailReport.update({
        where: { id },
        data: { status: 'SKIPPED', attempts, recipients: '', lastError: 'Nobody to send to: this unit has no unit head with an email address, and no boss is set up.', nextAttemptAt: null },
      });
      return;
    }
    await prisma.emailReport.update({ where: { id }, data: { status: 'SENDING', attempts, recipients: to.join(', ') } });
    const mail = await buildEmail(row.kind, row.unitId, row.unit.name, ymd, now);
    const status = await deliver({ ...mail, to });
    await prisma.emailReport.update({
      where: { id },
      data: { status, subject: mail.subject, html: mail.html, sentAt: now, lastError: null, nextAttemptAt: null },
    });
  } catch (e) {
    const retriesLeft = attempts <= emailConfig.retries;
    console.error(`Email ${row.kind} for ${row.unit.name} on ${ymd} failed (try ${attempts}):`, errorText(e));
    if (!retriesLeft) {
      await audit(null, {
        category: 'EMAIL',
        action: 'EMAIL_GAVE_UP',
        summary: `The ${row.kind === 'MORNING' ? 'morning' : 'closing'} report for ${row.unit.name}, ${ymd}, could not be sent after ${attempts} tries: ${errorText(e)}`,
      });
    }
    await prisma.emailReport.update({
      where: { id },
      data: {
        status: 'FAILED',
        lastError: errorText(e),
        nextAttemptAt: retriesLeft ? new Date(now.getTime() + emailConfig.retryMinutes * 60_000) : null,
      },
    });
  }
}

/** Creates the log row for a report if it doesn't exist yet, and sends it. Returns false if it already existed. */
async function sendOnce(kind: EmailKind, unitId: string, ymd: string, now: Date) {
  let id: string;
  try {
    id = (await prisma.emailReport.create({ data: { kind, unitId, workDate: dbDate(ymd) } })).id;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return false;
    throw e;
  }
  await attempt(id, now);
  return true;
}

let running = false;

/** One check of what is due. Safe to call often; does nothing if a check is already running. */
export async function tick(now = new Date()) {
  if (running) return;
  running = true;
  try {
    const s = await getSettings();
    const local = localTime(now, s.timezone);
    const ymd = local.date;

    // Retries first: failed reports from today whose wait is over.
    // (A report stuck in "sending" for 15 minutes, e.g. the server stopped mid-send, is retried too.)
    const stuck = new Date(now.getTime() - 15 * 60_000);
    const due = await prisma.emailReport.findMany({
      where: {
        workDate: dbDate(ymd),
        OR: [{ status: 'FAILED', nextAttemptAt: { lte: now } }, { status: 'SENDING', updatedAt: { lt: stuck } }],
      },
      select: { id: true },
    });
    for (const r of due) await attempt(r.id, now);

    if (!s.reportDays.split(',').includes(local.weekday)) return;
    if (await prisma.holiday.findUnique({ where: { date: dbDate(ymd) } })) return;

    const closing = hhmmToMinutes(s.closingReportTime);
    const kinds: EmailKind[] = [];
    if (local.minutes >= hhmmToMinutes(s.morningReportTime) && local.minutes < closing) kinds.push('MORNING');
    if (local.minutes >= closing) kinds.push('CLOSING');
    if (kinds.length === 0) return;

    const units = await unitsWithStaff();
    for (const kind of kinds) for (const u of units) await sendOnce(kind, u.id, ymd, now);
  } catch (e) {
    console.error('Email check failed:', e);
  } finally {
    running = false;
  }
}

/** The admin pressed Resend: send this report again now, whatever happened before. */
export async function resend(id: string, byId: string, now = new Date()) {
  await prisma.emailReport.update({ where: { id }, data: { resentById: byId, attempts: 0, nextAttemptAt: null } });
  await attempt(id, now);
  return prisma.emailReport.findUnique({ where: { id } });
}

let timer: NodeJS.Timeout | null = null;
export function startEmailSchedule() {
  void tick();
  timer = setInterval(() => void tick(), 60_000);
}
export function stopEmailSchedule() {
  if (timer) clearInterval(timer);
}
