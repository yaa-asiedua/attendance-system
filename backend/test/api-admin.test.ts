// What the admin can change, the rules that stop mistakes, record corrections, and the activity log.
import { beforeEach, describe, expect, it } from 'vitest';
import { addRecord, loginAs, people, prisma, resetData } from './helpers.js';

let admin: Awaited<ReturnType<typeof loginAs>>;
let p: Awaited<ReturnType<typeof people>>;
beforeEach(async () => {
  await resetData();
  admin = await loginAs('ADM001');
  p = await people();
});

describe('staff', () => {
  it('adds a person with a temporary PIN; names with Ghanaian letters are kept exactly', async () => {
    const res = await admin.post('/api/staff').send({ staffNumber: 'stf010', fullName: 'Ɔsei Kwabɛna Ŋmɛ', email: '', role: 'STAFF', unitId: p.STF002.unitId });
    expect(res.status).toBe(201);
    expect(res.body.tempPin).toMatch(/^\d{6}$/);
    expect(res.body.staff).toMatchObject({ staffNumber: 'STF010', fullName: 'Ɔsei Kwabɛna Ŋmɛ', mustChangePin: true });
  });
  it('refuses a Staff ID that is already used, and staff without a department', async () => {
    expect((await admin.post('/api/staff').send({ staffNumber: 'STF002', fullName: 'X', role: 'STAFF', unitId: p.STF002.unitId })).status).toBe(409);
    expect((await admin.post('/api/staff').send({ staffNumber: 'STF011', fullName: 'X', role: 'STAFF', unitId: null })).status).toBe(400);
  });
  it("won't let the admin switch off or demote themselves", async () => {
    expect((await admin.patch(`/api/staff/${p.ADM001.id}`).send({ isActive: false })).status).toBe(400);
    expect((await admin.patch(`/api/staff/${p.ADM001.id}`).send({ role: 'STAFF', unitId: p.STF002.unitId })).status).toBe(400);
  });
  it('switching someone off logs them out at once', async () => {
    const yaa = await loginAs('STF002');
    await admin.patch(`/api/staff/${p.STF002.id}`).send({ isActive: false }).expect(200);
    expect((await yaa.get('/api/auth/me')).status).toBe(401);
  });
});

describe('departments, leave, holidays, settings', () => {
  it("won't delete a department that still has staff", async () => {
    expect((await admin.delete(`/api/units/${p.STF002.unitId}`)).status).toBe(409);
  });
  it('refuses overlapping leave', async () => {
    await admin.post('/api/leave').send({ staffId: p.STF002.id, startDate: '2026-12-21', endDate: '2026-12-23' }).expect(201);
    expect((await admin.post('/api/leave').send({ staffId: p.STF002.id, startDate: '2026-12-23', endDate: '2026-12-24' })).status).toBe(409);
  });
  it('refuses two holidays on one date', async () => {
    expect((await admin.post('/api/holidays').send({ date: '2026-12-25', name: 'Again' })).status).toBe(409);
  });
  it('refuses settings that make no sense', async () => {
    expect((await admin.patch('/api/settings').send({ closingReportTime: '09:00' })).status).toBe(400);
    expect((await admin.patch('/api/settings').send({ timezone: 'Mars/Base' })).status).toBe(400);
    expect((await admin.patch('/api/settings').send({ reportDays: [] })).status).toBe(400);
    const ok = await admin.patch('/api/settings').send({ lateThreshold: '09:30', reportDays: ['FRI', 'MON'] });
    expect(ok.body.settings).toMatchObject({ lateThreshold: '09:30', reportDays: ['MON', 'FRI'] });
  });
});

describe('correcting a record', () => {
  const fix = (body: Record<string, unknown>) => admin.put('/api/attendance').send({ staffId: p.STF002.id, date: '2026-12-11', clockIn: null, clockOut: null, reason: 'Forgot to clock in', ...body });

  it('sets the times, works out late again, and marks the record', async () => {
    expect((await fix({ clockIn: '08:15', clockOut: '17:00' })).body.record).toMatchObject({ status: 'PRESENT', workedLabel: '8h 45m' });
    expect((await fix({ clockIn: '10:05', clockOut: '17:00', reason: 'Gate log' })).body.record.status).toBe('LATE');
    const rec = await prisma.attendanceRecord.findFirstOrThrow({ where: { staffId: p.STF002.id } });
    expect(rec).toMatchObject({ correctionNote: 'Gate log', correctedById: p.ADM001.id });
  });
  it('"didn\'t come in" removes the clock-in', async () => {
    await addRecord(p.STF002.id, '2026-12-11', '08:00');
    expect((await fix({})).body.record).toBeNull();
    expect(await prisma.attendanceRecord.count()).toBe(0);
  });
  it.each([
    ['no reason', { clockIn: '09:00', reason: '' }],
    ['clock-out before clock-in', { clockIn: '09:00', clockOut: '08:00' }],
    ['clock-out without clock-in', { clockOut: '08:00' }],
    ['a future day', { date: '2099-01-05', clockIn: '09:00' }],
    ['nothing changed', {}],
  ])('refuses %s', async (_name, body) => {
    expect((await fix(body)).status).toBe(400);
  });
});

describe('the activity log', () => {
  it('records logins, wrong PINs, changes and corrections, and never a PIN', async () => {
    const { default: request } = await import('supertest');
    const { app } = await import('./helpers.js');
    await request(app).post('/api/auth/login').send({ staffNumber: 'STF002', pin: '999999' });
    await request(app).post('/api/auth/login').send({ staffNumber: '482913', pin: '111111' }); // a PIN typed in the ID box
    await admin.patch(`/api/staff/${p.STF003.id}`).send({ email: 'b.new@example.com' }).expect(200);
    await admin.put('/api/attendance').send({ staffId: p.STF002.id, date: '2026-12-11', clockIn: '08:15', clockOut: null, reason: 'Forgot' }).expect(200);

    const { body } = await admin.get('/api/audit').expect(200);
    const actions = body.entries.map((e: { action: string }) => e.action);
    expect(actions).toEqual(expect.arrayContaining(['LOGIN', 'LOGIN_FAILED', 'STAFF_CHANGED', 'RECORD_CORRECTED']));
    const changed = body.entries.find((e: { action: string }) => e.action === 'STAFF_CHANGED');
    expect(changed.details.changes).toEqual([{ field: 'Email', from: 'benedicta@example.com', to: 'b.new@example.com' }]);
    const wrong = body.entries.find((e: { summary: string }) => e.summary.startsWith('Wrong PIN for Yaa'));
    expect(wrong.actorName).toBe("Someone using Yaa (STF002)'s Staff ID");
    const everything = JSON.stringify(await prisma.auditLog.findMany());
    for (const secret of ['123456', '999999', '111111', '482913']) expect(everything).not.toContain(secret);
  });
});

describe('downloads', () => {
  it('Excel and PDF come with the right file type and name', async () => {
    const x = await admin.get('/api/reports/excel?from=2026-12-01&to=2026-12-11').buffer(true).expect(200);
    expect(x.headers['content-type']).toMatch(/spreadsheetml/);
    expect(x.headers['content-disposition']).toMatch(/attendance-all-departments-2026-12-01-to-2026-12-11\.xlsx/);
    const pdf = await admin.get('/api/reports/pdf?from=2026-12-11&to=2026-12-11').buffer(true).expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
  });
});
