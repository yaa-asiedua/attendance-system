// Day statuses (dashboard), period reports and the Excel/PDF files.
import { beforeEach, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { attendanceForDay } from '../src/attendance/day.js';
import { buildReport } from '../src/reports/range.js';
import { reportToExcel } from '../src/reports/excel.js';
import { reportToPdf } from '../src/reports/pdf.js';
import { dbDate } from '../src/time.js';
import { addRecord, at, people, prisma, resetData } from './helpers.js';

let p: Awaited<ReturnType<typeof people>>;
beforeEach(async () => {
  await resetData();
  p = await people();
});

const statusOf = async (no: string, ymd: string, now: Date) => (await attendanceForDay(ymd, null, now)).rows.find((r) => r.staffNumber === no)!.status;

describe('status for a day', () => {
  it('no clock-in is "Not recorded" until the closing report, then Absent', async () => {
    expect(await statusOf('STF003', '2026-12-14', at('2026-12-14', '21:29'))).toBe('NOT_RECORDED');
    expect(await statusOf('STF003', '2026-12-14', at('2026-12-14', '21:30'))).toBe('ABSENT');
    expect(await statusOf('STF003', '2026-12-14', at('2026-12-15', '08:00'))).toBe('ABSENT');
  });
  it('leave, holidays and weekends are never Absent', async () => {
    await prisma.leave.create({ data: { staffId: p.STF003.id, startDate: dbDate('2026-12-14'), endDate: dbDate('2026-12-14'), approvedById: p.ADM001.id } });
    const later = at('2026-12-28', '12:00');
    expect(await statusOf('STF003', '2026-12-14', later)).toBe('ON_LEAVE');
    expect(await statusOf('STF003', '2026-12-25', later)).toBe('HOLIDAY');
    expect(await statusOf('STF003', '2026-12-19', later)).toBe('NOT_RECORDED'); // Saturday
  });
  it('someone who clocked in counts, even on leave', async () => {
    await prisma.leave.create({ data: { staffId: p.STF003.id, startDate: dbDate('2026-12-14'), endDate: dbDate('2026-12-14'), approvedById: p.ADM001.id } });
    await addRecord(p.STF003.id, '2026-12-14', '10:15', '16:00');
    const row = (await attendanceForDay('2026-12-14', null, at('2026-12-14', '22:00'))).rows.find((r) => r.staffNumber === 'STF003')!;
    expect(row).toMatchObject({ status: 'CLOCKED_OUT', arrival: 'LATE', clockIn: '10:15', clockOut: '16:00' });
  });
  it('counts and one department', async () => {
    await addRecord(p.STF002.id, '2026-12-14', '08:00');
    await addRecord(p.STF005.id, '2026-12-14', '10:30');
    const all = await attendanceForDay('2026-12-14', null, at('2026-12-14', '11:00'));
    expect(all.counts).toMatchObject({ total: 5, present: 1, late: 1, notRecorded: 3, absent: 0 });
    const ops = await attendanceForDay('2026-12-14', p.STF002.unitId, at('2026-12-14', '11:00'));
    expect(ops.rows.map((r) => r.fullName).sort()).toEqual(['Benedicta', 'Saad', 'Yaa']);
  });
  it("doesn't count switched-off accounts or the admin", async () => {
    await prisma.staff.update({ where: { id: p.STF003.id }, data: { isActive: false } });
    const day = await attendanceForDay('2026-12-14', null, at('2026-12-14', '11:00'));
    expect(day.rows.map((r) => r.staffNumber).sort()).toEqual(['STF001', 'STF002', 'STF004', 'STF005']);
  });
});

describe('reports over a period', () => {
  // 1-11 Dec 2026: 9 working days.
  async function twoWeeks() {
    const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'];
    for (const d of days) {
      await addRecord(p.STF001.id, d, '08:00', '17:00');
      if (d !== '2026-12-03') await addRecord(p.STF002.id, d, d === '2026-12-08' ? '10:15' : '08:30', '17:00');
      if (d < '2026-12-07') await addRecord(p.STF004.id, d, '09:00', '16:00');
      await addRecord(p.STF005.id, d, '10:30');
    }
    await addRecord(p.STF003.id, '2026-12-05', '09:00', '12:00'); // a Saturday
    await prisma.leave.create({ data: { staffId: p.STF004.id, startDate: dbDate('2026-12-07'), endDate: dbDate('2026-12-11'), approvedById: p.ADM001.id } });
    return buildReport('2026-12-01', '2026-12-11', null, at('2026-12-13', '12:00'));
  }

  it('works out each person correctly', async () => {
    const r = await twoWeeks();
    const s = Object.fromEntries(r.people.map((x) => [x.fullName, x.summary]));
    expect(s.Saad).toMatchObject({ workingDays: 9, present: 9, late: 0, absent: 0, attendanceRate: 100, totalLabel: '81h 0m', averageArrival: '08:00' });
    expect(s.Yaa).toMatchObject({ present: 7, late: 1, absent: 1, attendanceRate: 88.9, totalLabel: '66h 15m', averageArrival: '08:43' });
    expect(s.Benedicta).toMatchObject({ absent: 9, extraDays: 1, attendanceRate: 0, totalLabel: '3h 0m' });
    expect(s.Gabby).toMatchObject({ present: 4, onLeave: 5, absent: 0, attendanceRate: 100 });
    expect(s.Kabutey).toMatchObject({ late: 9, attendanceRate: 100, totalMinutes: 0 });
    expect(r.totals).toMatchObject({ people: 5, workingDays: 9, present: 20, late: 10, absent: 10, attendanceRate: 75 });
  });
  it('refuses backwards dates and periods over a year', async () => {
    await expect(buildReport('2026-12-11', '2026-12-01', null)).rejects.toMatchObject({ status: 400 });
    await expect(buildReport('2025-01-01', '2026-12-11', null)).rejects.toMatchObject({ status: 400 });
  });
  it('makes a real Excel file with a summary and the day-by-day detail', async () => {
    const buf = await reportToExcel(await twoWeeks());
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Summary', 'Daily detail']);
    const summary = wb.getWorksheet('Summary')!;
    const yaa = summary.getRows(7, 5)!.find((row) => row.getCell(2).value === 'Yaa')!;
    expect([yaa.getCell(6).value, yaa.getCell(7).value, yaa.getCell(8).value]).toEqual([7, 1, 1]);
  });
  it('makes a real PDF file', async () => {
    const buf = await reportToPdf(await buildReport('2026-12-14', '2026-12-14', null, at('2026-12-14', '22:00')));
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
