import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { config } from '../config.js';
import { HttpError } from '../http/errors.js';
import { burnTime, hashPin, pinProblem, verifyPin } from '../auth/pin.js';
import { createSession, readSession, revokeAllSessions, revokeSession } from '../auth/sessions.js';
import { clearAuthCookie, cookieOptions, currentUser, requireAuth } from '../auth/middleware.js';
import { audit, safeTypedId, who } from '../audit/log.js';

export const authRouter = Router();

const WRONG = 'Staff ID or PIN is incorrect.';

const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: config.loginRateLimitPer15Min,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many login attempts from this network. Please wait a few minutes.', code: 'RATE_LIMITED' },
});

const loginBody = z.object({
  staffNumber: z.string({ error: 'Enter your Staff ID.' }).trim().min(1, 'Enter your Staff ID.').max(50),
  pin: z.string({ error: 'Enter your PIN.' }).min(1, 'Enter your PIN.').max(50),
});

const minutesLeft = (until: Date) => Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60_000));

/** POST /api/auth/login  { staffNumber, pin } */
authRouter.post('/login', loginLimiter, async (req, res) => {
  const { staffNumber, pin } = loginBody.parse(req.body ?? {});
  const staff = await prisma.staff.findFirst({
    where: { staffNumber: { equals: staffNumber, mode: 'insensitive' } },
  });

  if (!staff || !staff.isActive) {
    await burnTime(pin);
    const typed = safeTypedId(staffNumber);
    await audit(req, {
      category: 'SECURITY',
      action: 'LOGIN_FAILED',
      actor: { id: staff?.id ?? null, name: staff ? `Someone using ${who(staff)}'s Staff ID` : `Unknown Staff ID "${typed}"` },
      target: staff ? { id: staff.id, name: who(staff) } : undefined,
      summary: staff ? `Login refused: ${who(staff)}'s account is switched off` : `Login with a Staff ID that doesn't exist ("${typed}")`,
    });
    throw new HttpError(401, WRONG, 'WRONG_CREDENTIALS');
  }

  const now = new Date();
  const person = { id: staff.id, name: who(staff) };
  // A wrong PIN may not be the real person, so it isn't put down to them.
  const someone = { id: staff.id, name: `Someone using ${who(staff)}'s Staff ID` };
  if (staff.lockedUntil && staff.lockedUntil > now) {
    await audit(req, { category: 'SECURITY', action: 'LOGIN_WHILE_LOCKED', actor: someone, target: person, summary: `Login tried while ${who(staff)}'s account is locked` });
    throw new HttpError(
      423,
      `Too many wrong PINs. Try again in ${minutesLeft(staff.lockedUntil)} minute(s), or ask the admin.`,
      'ACCOUNT_LOCKED'
    );
  }

  if (!(await verifyPin(pin, staff.pinHash))) {
    // A lock that has run out starts the count again from zero.
    const lockExpired = staff.lockedUntil !== null && staff.lockedUntil <= now;
    const attempts = (lockExpired ? 0 : staff.failedPinAttempts) + 1;
    const lock = attempts >= config.maxPinAttempts;
    await prisma.staff.update({
      where: { id: staff.id },
      data: {
        failedPinAttempts: lock ? 0 : attempts,
        lockedUntil: lock ? new Date(now.getTime() + config.lockMinutes * 60_000) : lockExpired ? null : undefined,
      },
    });
    await audit(req, {
      category: 'SECURITY',
      action: lock ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED',
      actor: someone,
      target: person,
      summary: lock
        ? `Wrong PIN ${config.maxPinAttempts} times: ${who(staff)}'s account locked for ${config.lockMinutes} minutes`
        : `Wrong PIN for ${who(staff)} (${attempts} of ${config.maxPinAttempts})`,
    });
    if (lock) {
      throw new HttpError(423, `Too many wrong PINs. Try again in ${config.lockMinutes} minutes, or ask the admin.`, 'ACCOUNT_LOCKED');
    }
    throw new HttpError(401, WRONG, 'WRONG_CREDENTIALS');
  }

  await prisma.staff.update({
    where: { id: staff.id },
    data: { failedPinAttempts: 0, lockedUntil: null, lastLoginAt: now },
  });
  const { token, expiresAt } = await createSession(staff.id, staff.role, { ip: req.ip, userAgent: req.get('user-agent') });
  res.cookie(config.cookieName, token, cookieOptions(expiresAt));
  const ctx = await readSession(token);
  await audit(req, { category: 'SECURITY', action: 'LOGIN', actor: person, target: person, summary: `${who(staff)} logged in` });
  res.json({ user: ctx!.user, expiresAt });
});

/** POST /api/auth/logout */
authRouter.post('/logout', async (req, res) => {
  if (req.auth) {
    await revokeSession(req.auth.sessionId);
    await audit(req, { category: 'SECURITY', action: 'LOGOUT', summary: `${who(req.auth.user)} logged out` });
  }
  clearAuthCookie(res);
  res.json({ ok: true });
});

/** GET /api/auth/me - who is logged in (used by the screens to check the pass is still good). */
authRouter.get('/me', requireAuth({ allowPendingPinChange: true }), (req, res) => {
  res.json({ user: currentUser(req) });
});

const changePinBody = z.object({
  currentPin: z.string({ error: 'Enter your current PIN.' }).min(1, 'Enter your current PIN.').max(50),
  newPin: z.string({ error: 'Enter a new PIN.' }).max(50),
});

/** POST /api/auth/change-pin  { currentPin, newPin } */
authRouter.post('/change-pin', requireAuth({ allowPendingPinChange: true }), async (req, res) => {
  const { currentPin, newPin } = changePinBody.parse(req.body ?? {});
  const user = currentUser(req);
  const staff = await prisma.staff.findUniqueOrThrow({ where: { id: user.id } });

  if (!(await verifyPin(currentPin, staff.pinHash))) {
    await audit(req, { category: 'SECURITY', action: 'PIN_CHANGE_FAILED', target: { id: staff.id, name: who(staff) }, summary: `${who(staff)} gave the wrong current PIN when changing PIN` });
    throw new HttpError(400, 'Your current PIN is not correct.', 'WRONG_CURRENT_PIN');
  }
  const problem = pinProblem(newPin);
  if (problem) throw new HttpError(400, problem, 'WEAK_PIN');
  if (newPin === currentPin) throw new HttpError(400, 'The new PIN must be different from the old one.', 'SAME_PIN');

  await prisma.staff.update({ where: { id: staff.id }, data: { pinHash: await hashPin(newPin), mustChangePin: false } });
  // Log out any other devices still using the old PIN's pass, but keep this one.
  await revokeAllSessions(staff.id, req.auth!.sessionId);
  await audit(req, {
    category: 'SECURITY',
    action: 'PIN_CHANGED',
    target: { id: staff.id, name: who(staff) },
    summary: staff.mustChangePin ? `${who(staff)} chose their own PIN (replacing a temporary one)` : `${who(staff)} changed their PIN`,
  });
  res.json({ ok: true });
});
