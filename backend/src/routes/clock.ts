import { Router } from 'express';
import { z } from 'zod';
import { getSettings } from '../settings.js';
import { revokeSession } from '../auth/sessions.js';
import { clearAuthCookie, currentUser, requireRole } from '../auth/middleware.js';
import { clock, getClockState, getRecentDays } from '../clock/service.js';
import { audit, who as label } from '../audit/log.js';

export const clockRouter = Router();

// Staff and unit heads clock in and out. The admin account is a system account, not a person who attends.
const canClock = requireRole('STAFF', 'UNIT_HEAD');

const person = (req: Parameters<typeof currentUser>[0]) => {
  const u = currentUser(req);
  return { fullName: u.fullName, initials: u.initials, staffNumber: u.staffNumber, unitName: u.unitName };
};

/** GET /api/clock - today's state, which button to show, and the person's recent days. */
clockRouter.get('/', ...canClock, async (req, res) => {
  const id = currentUser(req).id;
  const [state, recent] = await Promise.all([getClockState(id), getRecentDays(id)]);
  res.json({ person: person(req), ...state, recent });
});

const clockBody = z.object({
  expected: z.enum(['CLOCK_IN', 'CLOCK_OUT'], { error: 'Please refresh the page and try again.' }),
});

/**
 * POST /api/clock  { expected: "CLOCK_IN" | "CLOCK_OUT" }
 * Records the time, then logs the person out straight away.
 * The screen shows the confirmation for `autoLogoutSeconds`, then returns to the login page.
 */
clockRouter.post('/', ...canClock, async (req, res) => {
  const { expected } = clockBody.parse(req.body ?? {});
  const who = person(req);
  const result = await clock(currentUser(req).id, expected);
  await audit(req, {
    category: 'CLOCK',
    action: result.action,
    target: { id: currentUser(req).id, name: label(currentUser(req)) },
    summary:
      result.action === 'CLOCKED_IN'
        ? `${label(currentUser(req))} clocked in at ${result.time}${result.status === 'LATE' ? ' (late)' : ''}`
        : `${label(currentUser(req))} clocked out at ${result.time}${result.workedLabel ? `, worked ${result.workedLabel}` : ''}`,
  });
  await revokeSession(req.auth!.sessionId);
  clearAuthCookie(res);
  const { autoLogoutSeconds } = await getSettings();
  res.json({ person: who, ...result, loggedOut: true, autoLogoutSeconds });
});
