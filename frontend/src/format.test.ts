// Checks that times, dates and durations show the way the mockups do.
import { describe, expect, it, vi, afterEach } from 'vitest';
import { bankNow, duration, firstName, longDate, mediumDate, shortDate, to12h } from './format';

describe('times', () => {
  it('shows 12-hour times with AM/PM', () => {
    expect(to12h('08:42')).toBe('08:42 AM');
    expect(to12h('00:05')).toBe('12:05 AM');
    expect(to12h('12:00')).toBe('12:00 PM');
    expect(to12h('21:30')).toBe('09:30 PM');
    expect(to12h(null)).toBe('—');
  });
  it('shows hours worked', () => {
    expect(duration(492)).toBe('8h 12m');
    expect(duration(45)).toBe('45m');
    expect(duration(60)).toBe('1h 0m');
  });
});

describe('dates', () => {
  it('never shifts a day, whatever the computer’s time zone', () => {
    // Browsers differ on the comma after the weekday; the date itself must be right.
    expect(longDate('2026-12-12')).toMatch(/^Saturday,? 12 December 2026$/);
    expect(mediumDate('2026-12-12')).toBe('Sat 12 Dec 2026');
    expect(shortDate('2026-12-11')).toBe('Fri 11 Dec');
    expect(shortDate('2027-01-01')).toBe('Fri 1 Jan');
  });
});

describe("the bank's clock", () => {
  afterEach(() => vi.useRealTimers());
  it("uses the bank's time zone, not the phone's", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-14T23:30:00Z')); // 11:30 PM Monday in Accra, already Tuesday in Lagos
    expect(bankNow('Africa/Accra')).toEqual({ time: '11:30 PM', date: '2026-12-14' });
    expect(bankNow('Africa/Lagos').date).toBe('2026-12-15');
  });
});

describe('names', () => {
  it('picks the first name for "Thank you, …"', () => {
    expect(firstName('Yaa Asantewaa')).toBe('Yaa');
    expect(firstName('  Kwabɛna   Ɔsei ')).toBe('Kwabɛna');
  });
});
