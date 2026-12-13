// Shared helpers for the tests.
import request from 'supertest';
import { prisma } from '../src/db/prisma.js';
import { createApp } from '../src/app.js';
import { seedDemoData } from '../prisma/seed.js';
import { dbDate } from '../src/time.js';

export const app = createApp();
export { prisma };

/** Empties everything the tests change, then loads the demo staff again (PIN 123456 for all). */
export async function resetData() {
  await prisma.auditLog.deleteMany();
  await prisma.emailReport.deleteMany();
  await prisma.session.deleteMany();
  await prisma.leave.deleteMany();
  await prisma.attendanceRecord.deleteMany();
  await prisma.reportRecipient.deleteMany();
  await prisma.holiday.deleteMany();
  await prisma.staff.deleteMany({ where: { staffNumber: { notIn: ['ADM001', 'STF001', 'STF002', 'STF003', 'STF004', 'STF005'] } } });
  await prisma.staff.updateMany({ data: { unitId: null } });
  await prisma.unit.deleteMany();
  await prisma.settings.deleteMany();
  await seedDemoData(prisma, { quiet: true });
}

/** The demo people by Staff ID. */
export async function people() {
  return Object.fromEntries((await prisma.staff.findMany({ include: { unit: true } })).map((s) => [s.staffNumber, s]));
}

/** A logged-in browser-like agent (keeps the login cookie). */
export async function loginAs(staffNumber: string, pin = '123456') {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ staffNumber, pin });
  if (res.status !== 200) throw new Error(`Login as ${staffNumber} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

/** A moment in the bank's time (Africa/Accra = UTC). */
export const at = (ymd: string, hhmm: string) => new Date(`${ymd}T${hhmm}:00Z`);

/** Puts a clock-in (and optional clock-out) straight into the database. */
export async function addRecord(staffId: string, ymd: string, clockIn: string, clockOut?: string) {
  const i = at(ymd, clockIn);
  const o = clockOut ? at(ymd, clockOut) : null;
  return prisma.attendanceRecord.create({
    data: {
      staffId,
      workDate: dbDate(ymd),
      status: clockIn >= '10:00' ? 'LATE' : 'PRESENT',
      clockInAt: i,
      clockOutAt: o,
      workedMinutes: o ? Math.floor((o.getTime() - i.getTime()) / 60_000) : null,
    },
  });
}
