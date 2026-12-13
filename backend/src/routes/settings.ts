import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { getSettings } from '../settings.js';
import { requireRole } from '../auth/middleware.js';
import { HttpError } from '../http/errors.js';
import { hhmmToMinutes } from '../time.js';
import { audit, diff } from '../audit/log.js';

export const settingsRouter = Router();

const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;
const time = (label: string) => z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, `${label}: use a time like 10:00.`);
const validTimezone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

const settingsBody = z
  .object({
    bankName: z.string().trim().min(1, 'Enter the bank name.').max(100, 'That name is too long.'),
    timezone: z.string().refine(validTimezone, 'That time zone is not recognised (for example Africa/Accra).'),
    lateThreshold: time('Late from'),
    referenceStart: time('Office opens'),
    referenceEnd: time('Office closes'),
    clockOutCutoff: time('Clock-out allowed until'),
    morningReportTime: time('Morning report'),
    closingReportTime: time('Closing report'),
    reportDays: z.array(z.enum(DAYS)).min(1, 'Choose at least one working day.'),
    autoLogoutSeconds: z.number().int().min(3, 'Auto logout: at least 3 seconds.').max(30, 'Auto logout: at most 30 seconds.'),
  })
  .partial();

const shape = (s: Awaited<ReturnType<typeof getSettings>>) => ({ ...s, reportDays: s.reportDays.split(',') });

/** GET /api/settings - admin only. */
settingsRouter.get('/', ...requireRole('ADMIN'), async (_req, res) => {
  res.json({ settings: shape(await getSettings()) });
});

/** PATCH /api/settings - change any of the settings (admin only). */
settingsRouter.patch('/', ...requireRole('ADMIN'), async (req, res) => {
  const v = settingsBody.parse(req.body ?? {});
  const before = await getSettings();
  const merged = { ...before, ...v, reportDays: undefined };
  const m = (t: string) => hhmmToMinutes(t);
  if (m(merged.referenceEnd) <= m(merged.referenceStart)) throw new HttpError(400, 'The office must close after it opens.', 'INVALID_INPUT');
  if (m(merged.closingReportTime) <= m(merged.morningReportTime)) {
    throw new HttpError(400, 'The closing report must be later in the day than the morning report.', 'INVALID_INPUT');
  }
  if (m(merged.morningReportTime) < m(merged.lateThreshold)) {
    throw new HttpError(400, 'The morning report should go out after the late time, so it can say who is late.', 'INVALID_INPUT');
  }
  const updated = await prisma.settings.update({
    where: { id: 1 },
    data: { ...v, reportDays: v.reportDays ? DAYS.filter((d) => v.reportDays!.includes(d)).join(',') : undefined },
  });
  const changes = diff(before as unknown as Record<string, unknown>, updated as unknown as Record<string, unknown>, {
    bankName: 'Bank name',
    timezone: 'Time zone',
    lateThreshold: 'Late from',
    referenceStart: 'Office opens',
    referenceEnd: 'Office closes',
    clockOutCutoff: 'Last clock-out',
    morningReportTime: 'Morning report',
    closingReportTime: 'Closing report',
    reportDays: 'Working days',
    autoLogoutSeconds: 'Confirmation screen (seconds)',
  });
  if (changes.length) {
    await audit(req, { category: 'ADMIN', action: 'SETTINGS_CHANGED', summary: `Changed settings: ${changes.map((c) => c.field.toLowerCase()).join(', ')}`, details: { changes } });
  }
  res.json({ settings: shape(updated) });
});
