import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { HttpError } from '../http/errors.js';
import { currentUser, requireRole } from '../auth/middleware.js';
import { NO_UNIT } from './scope.js';
import { audit } from '../audit/log.js';

export const unitsRouter = Router();

const unitBody = z.object({
  name: z.string({ error: 'Enter a department name.' }).trim().min(1, 'Enter a department name.').max(80, 'That name is too long.'),
});

const duplicate = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

/** GET /api/units - admin: all departments; unit head: their own. With head names and people counts. */
unitsRouter.get('/', ...requireRole('ADMIN', 'UNIT_HEAD'), async (req, res) => {
  const user = currentUser(req);
  const units = await prisma.unit.findMany({
    where: user.role === 'ADMIN' ? {} : { id: user.unitId ?? NO_UNIT },
    orderBy: { name: 'asc' },
    include: { staff: { where: { isActive: true }, select: { fullName: true, role: true } } },
  });
  res.json({
    units: units.map((u) => ({
      id: u.id,
      name: u.name,
      activeStaff: u.staff.length,
      heads: u.staff.filter((s) => s.role === 'UNIT_HEAD').map((s) => s.fullName),
    })),
  });
});

/** POST /api/units { name } - admin only. */
unitsRouter.post('/', ...requireRole('ADMIN'), async (req, res) => {
  const { name } = unitBody.parse(req.body ?? {});
  try {
    const unit = await prisma.unit.create({ data: { name } });
    await audit(req, { category: 'ADMIN', action: 'UNIT_ADDED', target: { id: unit.id, name }, summary: `Added the department "${name}"` });
    res.status(201).json({ unit });
  } catch (e) {
    if (duplicate(e)) throw new HttpError(409, 'A department with that name already exists.', 'DUPLICATE');
    throw e;
  }
});

/** PATCH /api/units/:id { name } - rename, admin only. */
unitsRouter.patch('/:id', ...requireRole('ADMIN'), async (req, res) => {
  const { name } = unitBody.parse(req.body ?? {});
  try {
    const before = await prisma.unit.findUnique({ where: { id: String(req.params.id) } });
    const unit = await prisma.unit.update({ where: { id: String(req.params.id) }, data: { name } });
    if (before && before.name !== name) {
      await audit(req, {
        category: 'ADMIN',
        action: 'UNIT_RENAMED',
        target: { id: unit.id, name },
        summary: `Renamed the department "${before.name}" to "${name}"`,
        details: { changes: [{ field: 'Name', from: before.name, to: name }] },
      });
    }
    res.json({ unit });
  } catch (e) {
    if (duplicate(e)) throw new HttpError(409, 'A department with that name already exists.', 'DUPLICATE');
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') throw new HttpError(404, 'Department not found.', 'NOT_FOUND');
    throw e;
  }
});

/** DELETE /api/units/:id - admin only, and only when nobody (active or not) belongs to it. */
unitsRouter.delete('/:id', ...requireRole('ADMIN'), async (req, res) => {
  const id = String(req.params.id);
  const people = await prisma.staff.count({ where: { unitId: id } });
  if (people > 0) {
    throw new HttpError(409, `This department still has ${people} staff member(s). Move them to another department first.`, 'NOT_EMPTY');
  }
  const unit = await prisma.unit.findUnique({ where: { id } });
  if (!unit) throw new HttpError(404, 'Department not found.', 'NOT_FOUND');
  await prisma.unit.delete({ where: { id } });
  await audit(req, { category: 'ADMIN', action: 'UNIT_DELETED', target: { id, name: unit.name }, summary: `Deleted the department "${unit.name}"` });
  res.json({ ok: true });
});
