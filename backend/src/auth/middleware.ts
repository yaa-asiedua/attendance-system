import type { CookieOptions, Request, RequestHandler, Response } from 'express';
import type { Role } from '@prisma/client';
import { config } from '../config.js';
import { HttpError } from '../http/errors.js';
import { readSession, type AuthUser } from './sessions.js';

export function cookieOptions(expiresAt?: Date): CookieOptions {
  return {
    httpOnly: true, // page scripts can't read it
    secure: config.isProduction, // HTTPS only in production
    sameSite: 'lax', // not sent with form posts from other websites
    path: '/',
    ...(expiresAt ? { expires: expiresAt } : {}),
  };
}

export const clearAuthCookie = (res: Response) => res.clearCookie(config.cookieName, cookieOptions());

/** Runs on every request: if there's a valid pass in the cookie, records who the person is. */
export const attachAuth: RequestHandler = async (req, res, next) => {
  const token = req.cookies?.[config.cookieName];
  if (typeof token === 'string' && token) {
    const ctx = await readSession(token);
    if (ctx) req.auth = ctx;
    else clearAuthCookie(res);
  }
  next();
};

/**
 * Only for logged-in people. Someone holding a temporary PIN can't do anything except change it,
 * unless the route passes allowPendingPinChange.
 */
export function requireAuth(opts: { allowPendingPinChange?: boolean } = {}): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) throw new HttpError(401, 'Please log in.', 'NOT_LOGGED_IN');
    if (req.auth.user.mustChangePin && !opts.allowPendingPinChange) {
      throw new HttpError(403, 'Please choose a new PIN first.', 'PIN_CHANGE_REQUIRED');
    }
    next();
  };
}

/** Only for the listed roles (also requires login). */
export function requireRole(...roles: Role[]): RequestHandler[] {
  return [
    requireAuth(),
    (req, _res, next) => {
      if (!roles.includes(req.auth!.user.role)) throw new HttpError(403, "You don't have access to this.", 'FORBIDDEN');
      next();
    },
  ];
}

export const currentUser = (req: Request): AuthUser => {
  if (!req.auth) throw new HttpError(401, 'Please log in.', 'NOT_LOGGED_IN');
  return req.auth.user;
};

/**
 * Who may see a person's details:
 * admin = everyone; unit head = people in their own unit; staff = only themselves.
 */
export function canSeeStaff(viewer: AuthUser, target: { id: string; unitId: string | null }): boolean {
  if (viewer.role === 'ADMIN') return true;
  if (viewer.id === target.id) return true;
  return viewer.role === 'UNIT_HEAD' && viewer.unitId !== null && viewer.unitId === target.unitId;
}

/** Same rule for a whole unit: admin = any unit; unit head = only their own. */
export function canSeeUnit(viewer: AuthUser, unitId: string): boolean {
  if (viewer.role === 'ADMIN') return true;
  return viewer.role === 'UNIT_HEAD' && viewer.unitId === unitId;
}
