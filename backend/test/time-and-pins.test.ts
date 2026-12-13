// Small building blocks: the bank's local time, and the PIN rules.
import { describe, expect, it } from 'vitest';
import { durationLabel, hhmmToMinutes, localTime, localToUtc } from '../src/time.js';
import { generateTempPin, hashPin, pinProblem, verifyPin } from '../src/auth/pin.js';

describe("the bank's local time", () => {
  it('reads date, time and weekday in Accra', () => {
    expect(localTime(new Date('2026-12-14T09:59:00Z'), 'Africa/Accra')).toEqual({ date: '2026-12-14', time: '09:59', minutes: 599, weekday: 'MON' });
  });
  it('moves to the next day after midnight in a zone ahead of UTC', () => {
    expect(localTime(new Date('2026-12-14T23:30:00Z'), 'Africa/Lagos')).toMatchObject({ date: '2026-12-15', time: '00:30', weekday: 'TUE' });
  });
  it('turns a local time back into a real moment (including summer time)', () => {
    expect(localToUtc('2026-12-14', '08:00', 'Africa/Accra').toISOString()).toBe('2026-12-14T08:00:00.000Z');
    expect(localToUtc('2026-12-14', '08:00', 'Africa/Lagos').toISOString()).toBe('2026-12-14T07:00:00.000Z');
    expect(localToUtc('2026-07-01', '08:00', 'Europe/London').toISOString()).toBe('2026-07-01T07:00:00.000Z');
  });
  it('reads HH:MM and writes durations', () => {
    expect(hhmmToMinutes('10:00')).toBe(600);
    expect(() => hhmmToMinutes('25:00')).toThrow();
    expect(durationLabel(492)).toBe('8h 12m');
    expect(durationLabel(45)).toBe('45m');
  });
});

describe('PIN rules', () => {
  it.each(['12345', '1234567', 'abcdef', '12 456'])('refuses %s (not exactly 6 digits)', (pin) => expect(pinProblem(pin)).toMatch(/6 digits/));
  it.each(['111111', '000000'])('refuses %s (same digit)', (pin) => expect(pinProblem(pin)).toMatch(/same digit/));
  it.each(['123456', '654321', '890123', '345678'])('refuses %s (a sequence)', (pin) => expect(pinProblem(pin)).toMatch(/sequence/));
  it.each(['482913', '507261', '100200'])('accepts %s', (pin) => expect(pinProblem(pin)).toBeNull());
  it('makes temporary PINs that pass the rules', () => {
    for (let i = 0; i < 200; i++) expect(pinProblem(generateTempPin())).toBeNull();
  });
  it('stores PINs scrambled, and checks them', async () => {
    const hash = await hashPin('482913');
    expect(hash).not.toContain('482913');
    expect(await verifyPin('482913', hash)).toBe(true);
    expect(await verifyPin('482914', hash)).toBe(false);
  });
});
