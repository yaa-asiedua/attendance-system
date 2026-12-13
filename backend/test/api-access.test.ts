// Who may see and do what: staff, unit heads, the admin, and people who aren't logged in.
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app, loginAs, people, resetData } from './helpers.js';

beforeEach(resetData);

const MANAGER_PAGES = ['/api/dashboard', '/api/staff', '/api/units', '/api/leave', '/api/holidays', '/api/reports?from=2026-12-01&to=2026-12-11'];
const ADMIN_ONLY = ['/api/settings', '/api/emails', '/api/emails/recipients', '/api/audit'];

describe('not logged in', () => {
  it.each([...MANAGER_PAGES, ...ADMIN_ONLY, '/api/clock'])('%s needs a login', async (url) => {
    expect((await request(app).get(url)).status).toBe(401);
  });
});

describe('staff', () => {
  it.each([...MANAGER_PAGES, ...ADMIN_ONLY])('can not open %s', async (url) => {
    const yaa = await loginAs('STF002');
    expect((await yaa.get(url)).status).toBe(403);
  });
});

describe('unit heads', () => {
  it('see only their own department, whatever they ask for', async () => {
    const saad = await loginAs('STF001');
    const { STF004 } = await people();
    const other = STF004.unitId!;
    const dash = await saad.get(`/api/dashboard?unitId=${other}`).expect(200);
    expect(dash.body.unitName).toBe('Operations');
    expect(dash.body.rows.map((r: { fullName: string }) => r.fullName).sort()).toEqual(['Benedicta', 'Saad', 'Yaa']);
    const staff = await saad.get(`/api/staff?unitId=${other}`).expect(200);
    expect(staff.body.staff.every((s: { unitName: string }) => s.unitName === 'Operations')).toBe(true);
    const rep = await saad.get(`/api/reports?from=2026-12-01&to=2026-12-11&unitId=${other}`).expect(200);
    expect(rep.body.unitName).toBe('Operations');
    // Someone in another department looks the same as nobody at all ("not found"), so it can't be probed.
    expect((await saad.get(`/api/staff/${STF004.id}`)).status).toBe(404);
  });
  it.each(ADMIN_ONLY)('can not open %s', async (url) => {
    const saad = await loginAs('STF001');
    expect((await saad.get(url)).status).toBe(403);
  });
  it("can't change anything", async () => {
    const saad = await loginAs('STF001');
    const { STF002 } = await people();
    expect((await saad.patch(`/api/staff/${STF002.id}`).send({ fullName: 'X' })).status).toBe(403);
    expect((await saad.post(`/api/staff/${STF002.id}/reset-pin`)).status).toBe(403);
    expect((await saad.post('/api/units').send({ name: 'X' })).status).toBe(403);
    expect((await saad.put('/api/attendance').send({ staffId: STF002.id, date: '2026-12-11', clockIn: '09:00', clockOut: null, reason: 'test it' })).status).toBe(403);
  });
  it('can clock in like everyone else', async () => {
    const saad = await loginAs('STF001');
    expect((await saad.get('/api/clock')).status).toBe(200);
  });
});

describe('the admin', () => {
  it('sees everything, but does not clock in', async () => {
    const admin = await loginAs('ADM001');
    for (const url of [...MANAGER_PAGES, ...ADMIN_ONLY]) expect((await admin.get(url)).status, url).toBe(200);
    expect((await admin.get('/api/clock')).status).toBe(403);
  });
});
