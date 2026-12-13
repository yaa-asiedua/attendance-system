// The clock-in / clock-out rules, at chosen times of day. (Mon 14 Dec 2026; Accra = UTC.)
import { beforeEach, describe, expect, it } from 'vitest';
import { clock, getClockState } from '../src/clock/service.js';
import { at, people, prisma, resetData } from './helpers.js';

let p: Awaited<ReturnType<typeof people>>;
beforeEach(async () => {
  await resetData();
  p = await people();
});

describe('clocking in', () => {
  it('before 10:00 is Present, from 10:00 is Late', async () => {
    expect((await clock(p.STF002.id, 'CLOCK_IN', new Date('2026-12-14T09:59:59Z'))).status).toBe('PRESENT');
    expect((await clock(p.STF003.id, 'CLOCK_IN', at('2026-12-14', '10:00'))).status).toBe('LATE');
  });
  it('follows the late time in Settings', async () => {
    await prisma.settings.update({ where: { id: 1 }, data: { lateThreshold: '09:00' } });
    expect((await clock(p.STF002.id, 'CLOCK_IN', at('2026-12-14', '09:30'))).status).toBe('LATE');
  });
  it('never records two clock-ins on one day', async () => {
    await clock(p.STF002.id, 'CLOCK_IN', at('2026-12-14', '08:00'));
    await expect(clock(p.STF002.id, 'CLOCK_IN', at('2026-12-14', '08:01'))).rejects.toMatchObject({ status: 409 });
    expect(await prisma.attendanceRecord.count()).toBe(1);
  });
  it('two taps at the same moment still give one record', async () => {
    const results = await Promise.allSettled([clock(p.STF002.id, 'CLOCK_IN', at('2026-12-14', '08:00')), clock(p.STF002.id, 'CLOCK_IN', at('2026-12-14', '08:00'))]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.attendanceRecord.count()).toBe(1);
  });
  it('is allowed on a public holiday, with a note', async () => {
    const state = await getClockState(p.STF002.id, at('2026-12-25', '09:00'));
    expect(state.nextAction).toBe('CLOCK_IN');
    expect(state.notice).toMatch(/holiday/i);
  });
});

describe('clocking out', () => {
  it("can't happen before clocking in", async () => {
    await expect(clock(p.STF002.id, 'CLOCK_OUT', at('2026-12-14', '17:00'))).rejects.toMatchObject({ status: 409 });
  });
  it('records the hours worked', async () => {
    await clock(p.STF002.id, 'CLOCK_IN', new Date('2026-12-14T09:00:00Z'));
    const out = await clock(p.STF002.id, 'CLOCK_OUT', new Date('2026-12-14T17:30:30Z'));
    expect(out.workedMinutes).toBe(510);
    expect(out.workedLabel).toBe('8h 30m');
  });
  it('shows the right button through the day', async () => {
    expect((await getClockState(p.STF002.id, at('2026-12-14', '07:00'))).nextAction).toBe('CLOCK_IN');
    await clock(p.STF002.id, 'CLOCK_IN', at('2026-12-14', '08:00'));
    expect((await getClockState(p.STF002.id, at('2026-12-14', '12:00'))).nextAction).toBe('CLOCK_OUT');
    await clock(p.STF002.id, 'CLOCK_OUT', at('2026-12-14', '17:00'));
    expect((await getClockState(p.STF002.id, at('2026-12-14', '18:00'))).nextAction).toBe('DONE');
    await expect(clock(p.STF002.id, 'CLOCK_OUT', at('2026-12-14', '18:00'))).rejects.toMatchObject({ status: 409 });
  });
  it('closes at the last clock-out time', async () => {
    await prisma.settings.update({ where: { id: 1 }, data: { clockOutCutoff: '20:00' } });
    await clock(p.STF002.id, 'CLOCK_IN', at('2026-12-14', '08:00'));
    expect((await getClockState(p.STF002.id, at('2026-12-14', '20:01'))).nextAction).toBe('CLOCK_OUT_CLOSED');
    await expect(clock(p.STF002.id, 'CLOCK_OUT', at('2026-12-14', '20:01'))).rejects.toMatchObject({ status: 409 });
  });
  it('a new day starts at midnight', async () => {
    await clock(p.STF002.id, 'CLOCK_IN', at('2026-12-14', '08:00'));
    expect((await getClockState(p.STF002.id, at('2026-12-15', '00:01'))).nextAction).toBe('CLOCK_IN');
  });
});
