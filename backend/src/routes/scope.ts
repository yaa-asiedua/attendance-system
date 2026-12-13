import type { Request } from 'express';
import { currentUser } from '../auth/middleware.js';

/** A unit id no unit has, so a unit head without a unit sees nobody rather than everybody. */
export const NO_UNIT = '__none__';

/**
 * Which unit a dashboard request may look at.
 * Admin: the unit asked for, or all units (null). Unit head: always their own unit, whatever was asked.
 */
export function unitScope(req: Request): string | null {
  const user = currentUser(req);
  if (user.role === 'ADMIN') {
    const q = req.query.unitId;
    return typeof q === 'string' && q ? q : null;
  }
  return user.unitId ?? NO_UNIT;
}
