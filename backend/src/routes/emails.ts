import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { HttpError } from '../http/errors.js';
import { currentUser, requireRole } from '../auth/middleware.js';
import { getSettings } from '../settings.js';
import { dbDate, localTime } from '../time.js';
import { addDays, isValidYmd } from '../attendance/day.js';
import { buildEmail } from '../email/content.js';
import { emailConfig, emailMode } from '../email/transport.js';
import { recipientsFor, resend } from '../email/scheduler.js';
import { audit } from '../audit/log.js';

export const emailsRouter = Router();
const adminOnly = requireRole('ADMIN');
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** GET /api/emails?from=&to= - the delivery log (default: the last 14 days), plus how email is set up. */
emailsRouter.get('/', ...adminOnly, async (req, res) => {
  const s = await getSettings();
  const today = localTime(new Date(), s.timezone).date;
  const to = isValidYmd(req.query.to) ? req.query.to : today;
  const from = isValidYmd(req.query.from) ? req.query.from : addDays(to, -13);
  const rows = await prisma.emailReport.findMany({
    where: { workDate: { gte: dbDate(from), lte: dbDate(to) } },
    include: { unit: { select: { name: true } } },
    orderBy: [{ workDate: 'desc' }, { kind: 'desc' }, { unit: { name: 'asc' } }],
  });
  res.json({
    mode: emailMode(),
    from: emailConfig.from,
    retries: emailConfig.retries,
    retryMinutes: emailConfig.retryMinutes,
    morningReportTime: s.morningReportTime,
    closingReportTime: s.closingReportTime,
    reportDays: s.reportDays.split(','),
    log: rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      date: ymd(r.workDate),
      unitName: r.unit.name,
      status: r.status,
      recipients: r.recipients ? r.recipients.split(', ') : [],
      subject: r.subject,
      attempts: r.attempts,
      lastError: r.lastError,
      // Retries only happen on the day itself.
      nextAttemptAt: ymd(r.workDate) === today ? r.nextAttemptAt : null,
      sentAt: r.sentAt ? localTime(r.sentAt, s.timezone).time : null,
      resent: !!r.resentById,
      canView: !!r.html,
    })),
  });
});

/** GET /api/emails/:id/view - the email as it was sent, to read in the browser. */
emailsRouter.get('/:id/view', ...adminOnly, async (req, res) => {
  const r = await prisma.emailReport.findUnique({ where: { id: String(req.params.id) } });
  if (!r?.html) throw new HttpError(404, 'That email has no saved copy.', 'NOT_FOUND');
  // The email is our own HTML; still, lock it down: no scripts, no outside requests.
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:");
  res.type('html').send(r.html);
});

/** POST /api/emails/:id/resend - send this report again now. */
emailsRouter.post('/:id/resend', ...adminOnly, async (req, res) => {
  const r = await prisma.emailReport.findUnique({ where: { id: String(req.params.id) }, include: { unit: true } });
  if (!r) throw new HttpError(404, 'That report was not found.', 'NOT_FOUND');
  if (r.status === 'SENDING') throw new HttpError(409, 'This report is being sent right now. Wait a minute and check again.', 'BUSY');
  const after = await resend(r.id, currentUser(req).id);
  await audit(req, {
    category: 'EMAIL',
    action: 'EMAIL_RESENT',
    summary: `Resent the ${r.kind === 'MORNING' ? 'morning' : 'closing'} report for ${r.unit.name}, ${ymd(r.workDate)}: ${after?.status === 'FAILED' ? `failed (${after.lastError})` : after?.status === 'SAVED' ? 'saved (preview mode)' : 'sent'}`,
  });
  res.json({ status: after?.status, lastError: after?.lastError ?? null });
});

/** GET /api/emails/sample?kind=MORNING|CLOSING&unitId= - what a unit's email would look like right now. Nothing is sent or logged. */
emailsRouter.get('/sample', ...adminOnly, async (req, res) => {
  const kind = req.query.kind === 'CLOSING' ? 'CLOSING' : 'MORNING';
  const unit = await prisma.unit.findUnique({ where: { id: String(req.query.unitId ?? '') } });
  if (!unit) throw new HttpError(404, 'Choose a department.', 'NOT_FOUND');
  const s = await getSettings();
  const mail = await buildEmail(kind, unit.id, unit.name, localTime(new Date(), s.timezone).date);
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:");
  res.type('html').send(mail.html);
});

// ---------- Bosses and other people who receive the reports ----------

/** GET /api/emails/recipients - the extra recipients, and who each unit's report goes to in total. */
emailsRouter.get('/recipients', ...adminOnly, async (_req, res) => {
  const [list, units] = await Promise.all([
    prisma.reportRecipient.findMany({ include: { unit: { select: { name: true } } }, orderBy: [{ unitId: 'asc' }, { name: 'asc' }] }),
    prisma.unit.findMany({ orderBy: { name: 'asc' } }),
  ]);
  const perUnit = await Promise.all(
    units.map(async (u) => {
      const heads = await prisma.staff.findMany({ where: { unitId: u.id, role: 'UNIT_HEAD', isActive: true }, select: { fullName: true, email: true } });
      return { unitId: u.id, unitName: u.name, heads, sendTo: await recipientsFor(u.id) };
    })
  );
  res.json({
    recipients: list.map((r) => ({ id: r.id, name: r.name, email: r.email, unitId: r.unitId, unitName: r.unit?.name ?? null })),
    perUnit,
  });
});

const recipientBody = z.object({
  name: z.string({ error: 'Enter a name.' }).trim().min(1, 'Enter a name.').max(100, 'That name is too long.'),
  email: z
    .string({ error: 'Enter an email address.' })
    .trim()
    .toLowerCase()
    .max(200)
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "That email address doesn't look right."),
  unitId: z.string().nullable().optional(),
});

/** POST /api/emails/recipients { name, email, unitId|null } - add a boss (null = gets every unit's reports). */
emailsRouter.post('/recipients', ...adminOnly, async (req, res) => {
  const v = recipientBody.parse(req.body);
  const unitId = v.unitId || null;
  if (unitId && !(await prisma.unit.findUnique({ where: { id: unitId } }))) throw new HttpError(400, 'Choose a valid department.', 'INVALID_INPUT');
  // (The database allows the same address twice when "all units" is chosen, so check here.)
  if (await prisma.reportRecipient.findFirst({ where: { email: v.email, unitId } }))
    throw new HttpError(409, 'That address already gets these reports.', 'DUPLICATE');
  const r = await prisma.reportRecipient.create({ data: { name: v.name, email: v.email, unitId }, include: { unit: true } });
  await audit(req, { category: 'EMAIL', action: 'RECIPIENT_ADDED', summary: `Added ${v.name} <${v.email}> to the reports for ${r.unit?.name ?? 'all departments'}` });
  res.status(201).json({ recipient: { id: r.id } });
});

/** DELETE /api/emails/recipients/:id */
emailsRouter.delete('/recipients/:id', ...adminOnly, async (req, res) => {
  const r = await prisma.reportRecipient.findUnique({ where: { id: String(req.params.id) }, include: { unit: true } });
  if (!r) throw new HttpError(404, 'That recipient was not found.', 'NOT_FOUND');
  await prisma.reportRecipient.delete({ where: { id: r.id } });
  await audit(req, { category: 'EMAIL', action: 'RECIPIENT_REMOVED', summary: `Removed ${r.name} <${r.email}> from the reports for ${r.unit?.name ?? 'all departments'}` });
  res.json({ ok: true });
});
