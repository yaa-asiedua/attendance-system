// Logging in, PINs, lockouts and logging out, through the real server.
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app, loginAs, people, prisma, resetData } from './helpers.js';

beforeEach(resetData);
const login = (staffNumber: string, pin: string) => request(app).post('/api/auth/login').send({ staffNumber, pin });

describe('logging in', () => {
  it('works with the right Staff ID (any case) and PIN, and gives a safe cookie', async () => {
    const res = await login('stf002', '123456');
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ staffNumber: 'STF002', role: 'STAFF' });
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/uams_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });
  it("gives the same message for a wrong PIN and a Staff ID that doesn't exist", async () => {
    const a = await login('STF002', '999999');
    const b = await login('NOBODY', '999999');
    expect([a.status, b.status]).toEqual([401, 401]);
    expect(a.body.error).toBe(b.body.error);
  });
  it('locks the account after 5 wrong PINs, even for the right PIN; the admin can unlock', async () => {
    for (let i = 0; i < 4; i++) expect((await login('STF002', '999999')).status).toBe(401);
    expect((await login('STF002', '999999')).status).toBe(423);
    expect((await login('STF002', '123456')).status).toBe(423);
    const admin = await loginAs('ADM001');
    const { STF002 } = await people();
    await admin.post(`/api/staff/${STF002.id}/unlock`).expect(200);
    expect((await login('STF002', '123456')).status).toBe(200);
  });
  it('a switched-off account cannot log in', async () => {
    await prisma.staff.update({ where: { staffNumber: 'STF003' }, data: { isActive: false } });
    expect((await login('STF003', '123456')).status).toBe(401);
  });
});

describe('temporary PINs', () => {
  it('must be changed before doing anything else; weak PINs refused', async () => {
    const admin = await loginAs('ADM001');
    const { STF002 } = await people();
    const { body } = await admin.post(`/api/staff/${STF002.id}/reset-pin`).expect(200);
    expect(body.tempPin).toMatch(/^\d{6}$/);
    expect((await login('STF002', '123456')).status).toBe(401); // old PIN stops working

    const yaa = await loginAs('STF002', body.tempPin);
    expect((await yaa.get('/api/clock')).body.code).toBe('PIN_CHANGE_REQUIRED');
    expect((await yaa.post('/api/auth/change-pin').send({ currentPin: body.tempPin, newPin: '123456' })).status).toBe(400);
    expect((await yaa.post('/api/auth/change-pin').send({ currentPin: '000001', newPin: '482913' })).status).toBe(400);
    await yaa.post('/api/auth/change-pin').send({ currentPin: body.tempPin, newPin: '482913' }).expect(200);
    await yaa.get('/api/clock').expect(200);
    expect((await login('STF002', '482913')).status).toBe(200);
  });
});

describe('logging out', () => {
  it('ends the login straight away', async () => {
    const yaa = await loginAs('STF002');
    await yaa.post('/api/auth/logout').expect(200);
    expect((await yaa.get('/api/auth/me')).status).toBe(401);
  });
  it('clocking in logs the person out', async () => {
    const yaa = await loginAs('STF002');
    const res = await yaa.post('/api/clock').send({ expected: 'CLOCK_IN' });
    expect(res.status).toBe(200);
    expect(res.body.loggedOut).toBe(true);
    expect((await yaa.get('/api/auth/me')).status).toBe(401);
  });
});
