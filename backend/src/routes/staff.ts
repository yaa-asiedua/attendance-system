import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { HttpError } from '../http/errors.js';
import { generateTempPin, hashPin } from '../auth/pin.js';
import { initials, revokeAllSessions } from '../auth/sessions.js';
import { canSeeStaff, currentUser, requireAuth, requireRole } from '../auth/middleware.js';
import { NO_UNIT } from './scope.js';
import { audit, diff, who } from '../audit/log.js';

const ROLE_WORD = { STAFF: 'staff', UNIT_HEAD: 'unit head', ADMIN: 'admin' } as const;

export const staffRouter = Router();

// Never send the PIN hash to the screens.
const publicFields = {
  id: true,
  staffNumber: true,
  fullName: true,
  email: true,
  role: true,
  unitId: true,
  isActive: true,
  mustChangePin: true,
  lockedUntil: true,
  lastLoginAt: true,
  unit: { select: { name: true } },
} as const;

type Row = Prisma.StaffGetPayload<{ select: typeof publicFields }>;
const shape = ({ unit, lockedUntil, ...s }: Row) => ({
  ...s,
  unitName: unit?.name ?? null,
  initials: initials(s.fullName),
  locked: lockedUntil !== null && lockedUntil > new Date(),
});

/** GET /api/staff?unitId= - admin sees everyone (optionally one unit); a unit head sees their own unit. */
staffRouter.get('/', ...requireRole('ADMIN', 'UNIT_HEAD'), async (req, res) => {
  const user = currentUser(req);
  const q = typeof req.query.unitId === 'string' && req.query.unitId ? req.query.unitId : undefined;
  const where = user.role === 'ADMIN' ? (q ? { unitId: q } : {}) : { unitId: user.unitId ?? NO_UNIT };
  const staff = await prisma.staff.findMany({ where, select: publicFields, orderBy: [{ isActive: 'desc' }, { staffNumber: 'asc' }] });
  res.json({ staff: staff.map(shape) });
});

/** GET /api/staff/:id - one person, if you're allowed to see them. */
staffRouter.get('/:id', requireAuth(), async (req, res) => {
  const user = currentUser(req);
  const s = await prisma.staff.findUnique({ where: { id: String(req.params.id) }, select: publicFields });
  // "Not found" either way, so people can't probe for others' records.
  if (!s || !canSeeStaff(user, s)) throw new HttpError(404, 'Staff member not found.', 'NOT_FOUND');
  res.json({ staff: shape(s) });
});

const ROLES = ['STAFF', 'UNIT_HEAD', 'ADMIN'] as const;
const staffFields = z.object({
  staffNumber: z
    .string({ error: 'Enter a Staff ID.' })
    .trim()
    .min(1, 'Enter a Staff ID.')
    .max(30, 'That Staff ID is too long.')
    .regex(/^[A-Za-z0-9._-]+$/, 'A Staff ID can only use letters, numbers, dots, dashes and underscores.')
    .transform((s) => s.toUpperCase()),
  fullName: z.string({ error: 'Enter the full name.' }).trim().min(1, 'Enter the full name.').max(100, 'That name is too long.'),
  email: z
    .string()
    .trim()
    .max(200)
    .transform((s) => s.toLowerCase())
    .refine((s) => s === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s), 'That email address doesn\'t look right.')
    .optional(),
  role: z.enum(ROLES, { error: 'Choose a role.' }),
  unitId: z.string().nullable().optional(),
  isActive: z.boolean().optional(),
});

/** Checks the rules shared by "add" and "edit". Returns the cleaned values to save. */
async function checkStaff(v: Partial<z.infer<typeof staffFields>>, existingId?: string) {
  if (v.staffNumber) {
    const clash = await prisma.staff.findFirst({
      where: { staffNumber: { equals: v.staffNumber, mode: 'insensitive' }, ...(existingId ? { id: { not: existingId } } : {}) },
    });
    if (clash) throw new HttpError(409, `Staff ID ${v.staffNumber} is already used by ${clash.fullName}.`, 'DUPLICATE');
  }
  if (v.email) {
    const clash = await prisma.staff.findFirst({ where: { email: v.email, ...(existingId ? { id: { not: existingId } } : {}) } });
    if (clash) throw new HttpError(409, `That email address is already used by ${clash.fullName}.`, 'DUPLICATE');
  }
  if (v.role) {
    // Staff and unit heads must belong to a department; the admin account doesn't.
    if (v.role === 'ADMIN') v.unitId = null;
    else {
      if (!v.unitId) throw new HttpError(400, 'Choose a department.', 'INVALID_INPUT');
      if (!(await prisma.unit.findUnique({ where: { id: v.unitId } }))) throw new HttpError(400, 'Choose a valid department.', 'INVALID_INPUT');
    }
  }
  return { ...v, email: v.email === '' ? null : v.email };
}

/** POST /api/staff - add a person (admin only). Returns their temporary PIN, shown once. */
staffRouter.post('/', ...requireRole('ADMIN'), async (req, res) => {
  const v = await checkStaff(staffFields.omit({ isActive: true }).parse(req.body ?? {}));
  const tempPin = generateTempPin();
  const created = await prisma.staff.create({
    data: {
      staffNumber: v.staffNumber!,
      fullName: v.fullName!,
      email: v.email ?? null,
      role: v.role!,
      unitId: v.unitId ?? null,
      pinHash: await hashPin(tempPin),
      mustChangePin: true,
    },
    select: publicFields,
  });
  await audit(req, {
    category: 'ADMIN',
    action: 'STAFF_ADDED',
    target: { id: created.id, name: who(created) },
    summary: `Added ${who(created)} as ${ROLE_WORD[created.role]}${created.unit ? ` in ${created.unit.name}` : ''}, with a temporary PIN`,
  });
  res.status(201).json({ staff: shape(created), tempPin });
});

/** PATCH /api/staff/:id - change details, department, role, or switch the account off/on (admin only). */
staffRouter.patch('/:id', ...requireRole('ADMIN'), async (req, res) => {
  const me = currentUser(req);
  const target = await prisma.staff.findUnique({ where: { id: String(req.params.id) } });
  if (!target) throw new HttpError(404, 'Staff member not found.', 'NOT_FOUND');
  const body = staffFields.partial().parse(req.body ?? {});
  // Role and department are checked together.
  const role = body.role ?? target.role;
  const unitId = body.unitId !== undefined ? body.unitId : target.unitId;
  const v = await checkStaff({ ...body, role, unitId }, target.id);

  if (target.id === me.id && (v.isActive === false || v.role !== 'ADMIN')) {
    throw new HttpError(400, "You can't switch off or change the role of your own account.", 'SELF_CHANGE');
  }
  // Never leave the system without an active admin.
  const losingAdmin = target.role === 'ADMIN' && target.isActive && (v.role !== 'ADMIN' || v.isActive === false);
  if (losingAdmin && (await prisma.staff.count({ where: { role: 'ADMIN', isActive: true } })) <= 1) {
    throw new HttpError(400, 'There must always be at least one active admin.', 'LAST_ADMIN');
  }

  const updated = await prisma.staff.update({
    where: { id: target.id },
    data: {
      staffNumber: v.staffNumber,
      fullName: v.fullName,
      email: body.email !== undefined ? v.email : undefined,
      role: v.role,
      unitId: v.unitId,
      isActive: v.isActive,
    },
    select: publicFields,
  });
  // Switched off or role changed: end their logins so the change takes effect straight away.
  if (v.isActive === false || v.role !== target.role) await revokeAllSessions(target.id);
  const unitNames = new Map((await prisma.unit.findMany({ select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const changes = diff(
    { ...target } as Record<string, unknown>,
    { staffNumber: v.staffNumber, fullName: v.fullName, email: body.email !== undefined ? v.email : undefined, role: v.role, unitId: v.unitId, isActive: v.isActive },
    { staffNumber: 'Staff ID', fullName: 'Name', email: 'Email', role: 'Role', unitId: 'Department', isActive: 'Account' },
    (k, val) =>
      val == null || val === ''
        ? null
        : k === 'role'
          ? ROLE_WORD[val as keyof typeof ROLE_WORD]
          : k === 'unitId'
            ? (unitNames.get(String(val)) ?? 'unknown')
            : k === 'isActive'
              ? (val ? 'switched on' : 'switched off')
              : String(val)
  );
  if (changes.length) {
    await audit(req, {
      category: 'ADMIN',
      action: 'STAFF_CHANGED',
      target: { id: updated.id, name: who(updated) },
      summary:
        v.isActive === false && target.isActive
          ? `Switched off ${who(updated)}'s account`
          : v.isActive === true && !target.isActive
            ? `Switched ${who(updated)}'s account back on`
            : `Changed ${who(updated)}: ${changes.map((c) => c.field.toLowerCase()).join(', ')}`,
      details: { changes },
    });
  }
  res.json({ staff: shape(updated) });
});

/**
 * POST /api/staff/:id/reset-pin - admin only.
 * Makes a new temporary PIN (shown once), unlocks the account, logs the person out everywhere,
 * and makes them choose their own PIN at next login.
 */
staffRouter.post('/:id/reset-pin', ...requireRole('ADMIN'), async (req, res) => {
  const target = await prisma.staff.findUnique({ where: { id: String(req.params.id) } });
  if (!target) throw new HttpError(404, 'Staff member not found.', 'NOT_FOUND');
  const tempPin = generateTempPin();
  await prisma.staff.update({
    where: { id: target.id },
    data: { pinHash: await hashPin(tempPin), mustChangePin: true, failedPinAttempts: 0, lockedUntil: null },
  });
  await revokeAllSessions(target.id);
  await audit(req, { category: 'SECURITY', action: 'PIN_RESET', target: { id: target.id, name: who(target) }, summary: `Gave ${who(target)} a new temporary PIN` });
  res.json({ staffNumber: target.staffNumber, fullName: target.fullName, tempPin });
});

/** POST /api/staff/:id/unlock - lift a wrong-PIN lock without changing the PIN (admin only). */
staffRouter.post('/:id/unlock', ...requireRole('ADMIN'), async (req, res) => {
  const target = await prisma.staff.findUnique({ where: { id: String(req.params.id) } });
  if (!target) throw new HttpError(404, 'Staff member not found.', 'NOT_FOUND');
  await prisma.staff.update({ where: { id: target.id }, data: { failedPinAttempts: 0, lockedUntil: null } });
  await audit(req, { category: 'SECURITY', action: 'ACCOUNT_UNLOCKED', target: { id: target.id, name: who(target) }, summary: `Unlocked ${who(target)}'s account` });
  res.json({ ok: true });
});
