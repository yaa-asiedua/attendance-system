// The morning and closing emails: timing, never twice, retries, missed reports, recipients.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resend, tick } from '../src/email/scheduler.js';
import { emailConfig } from '../src/email/transport.js';
import { dbDate } from '../src/time.js';
import { addRecord, at, people, prisma, resetData } from './helpers.js';

let p: Awaited<ReturnType<typeof people>>;
const original = { ...emailConfig };
beforeAll(() => {
  emailConfig.previewDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uams-email-test-')) + path.sep;
});
afterAll(() => {
  fs.rmSync(emailConfig.previewDir, { recursive: true, force: true });
  Object.assign(emailConfig, original);
});
beforeEach(async () => {
  await resetData();
  p = await people();
  Object.assign(emailConfig, { host: '', port: original.port });
});

const log = (ymd: string) => prisma.emailReport.findMany({ where: { workDate: dbDate(ymd) }, include: { unit: true }, orderBy: [{ kind: 'asc' }, { unit: { name: 'asc' } }] });

describe('when reports go out', () => {
  it('nothing before 10:30; one morning report per department at 10:30; never twice', async () => {
    await tick(at('2026-12-14', '10:29'));
    expect(await log('2026-12-14')).toHaveLength(0);
    await tick(at('2026-12-14', '10:30'));
    await tick(at('2026-12-14', '10:31'));
    await tick(at('2026-12-14', '15:00'));
    const rows = await log('2026-12-14');
    expect(rows.map((r) => `${r.kind}/${r.unit.name}/${r.status}`)).toEqual(['MORNING/Customer Service/SAVED', 'MORNING/Operations/SAVED']);
  });
  it('goes to the unit head and the bosses', async () => {
    await tick(at('2026-12-14', '10:30'));
    const ops = (await log('2026-12-14')).find((r) => r.unit.name === 'Operations')!;
    expect(ops.recipients).toBe('saad@example.com, boss.one@example.com, boss.two@example.com');
    expect(ops.subject).toBe('Morning attendance – Operations – Mon 14 Dec 2026');
  });
  it('the closing report lists absent people and has Excel and PDF attached', async () => {
    await addRecord(p.STF004.id, '2026-12-14', '09:00', '17:00');
    await tick(at('2026-12-14', '21:30'));
    const cs = (await log('2026-12-14')).find((r) => r.kind === 'CLOSING' && r.unit.name === 'Customer Service')!;
    expect(cs.html).toMatch(/Kabutey.*?Absent/s);
    const files = fs.readdirSync(path.join(emailConfig.previewDir, '2026-12-14'));
    expect(files).toEqual(expect.arrayContaining(['attendance-customer-service-2026-12-14.xlsx', 'attendance-customer-service-2026-12-14.pdf', 'closing-customer-service.eml']));
  });
  it('no emails on weekends or public holidays', async () => {
    await tick(at('2026-12-19', '22:00'));
    await tick(at('2026-12-25', '22:00'));
    expect(await prisma.emailReport.count()).toBe(0);
  });
});

describe('when the server was off', () => {
  it('a missed closing report goes out when it comes back, the same day', async () => {
    await tick(at('2026-12-14', '23:10'));
    expect((await log('2026-12-14')).map((r) => r.kind)).toEqual(['CLOSING', 'CLOSING']);
  });
  it("a morning report isn't sent once it's past closing time", async () => {
    await tick(at('2026-12-14', '22:00'));
    expect((await log('2026-12-14')).some((r) => r.kind === 'MORNING')).toBe(false);
  });
  it("yesterday's reports aren't sent the next day", async () => {
    await tick(at('2026-12-15', '09:00'));
    expect(await prisma.emailReport.count()).toBe(0);
  });
});

describe('when sending fails', () => {
  // The failures below are on purpose; keep their warnings out of the test output.
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => vi.restoreAllMocks());
  it('tries again every 5 minutes, 3 more times, then stops; Resend works', async () => {
    Object.assign(emailConfig, { host: '127.0.0.1', port: 1 }); // nothing listens there
    await tick(at('2026-12-14', '10:30'));
    let rows = await log('2026-12-14');
    expect(rows.every((r) => r.status === 'FAILED' && r.attempts === 1)).toBe(true);
    expect(rows[0].nextAttemptAt?.toISOString()).toBe(at('2026-12-14', '10:35').toISOString());
    await tick(at('2026-12-14', '10:33'));
    expect((await log('2026-12-14'))[0].attempts).toBe(1);
    for (const t of ['10:35', '10:40', '10:45', '10:50', '10:55']) await tick(at('2026-12-14', t));
    rows = await log('2026-12-14');
    expect(rows.map((r) => r.attempts)).toEqual([4, 4]);
    expect(rows[0].nextAttemptAt).toBeNull();
    expect(await prisma.auditLog.count({ where: { action: 'EMAIL_GAVE_UP' } })).toBe(2);

    Object.assign(emailConfig, { host: '' });
    await resend(rows[0].id, p.ADM001.id, at('2026-12-14', '11:00'));
    expect((await prisma.emailReport.findUnique({ where: { id: rows[0].id } }))?.status).toBe('SAVED');
  });
  it('a department with nobody to send to is logged as not sent', async () => {
    await prisma.reportRecipient.updateMany({ data: { isActive: false } });
    await prisma.staff.update({ where: { id: p.STF004.id }, data: { email: null } });
    await tick(at('2026-12-14', '10:30'));
    const cs = (await log('2026-12-14')).find((r) => r.unit.name === 'Customer Service')!;
    expect(cs.status).toBe('SKIPPED');
    expect(cs.lastError).toMatch(/Nobody to send to/);
  });
});
