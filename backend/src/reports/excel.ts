// The Excel download: a "Summary" sheet (one row per person) and a "Daily detail" sheet (one row per person per day).
import ExcelJS from 'exceljs';
import type { Report } from './range.js';
import { STATUS_COLOUR, dayColourKey, dayLabel, hours, niceDate, niceDay, periodLabel, reportTitle, time12 } from './labels.js';

const AMBER = 'FFF59E0B';
const DARK = 'FF292524';

function header(ws: ExcelJS.Worksheet, r: Report, columns: number) {
  ws.addRow([r.bankName]).font = { bold: true, size: 14 };
  ws.addRow([`${reportTitle(r)} · ${r.unitName ?? 'All departments'}`]).font = { bold: true, size: 12 };
  ws.addRow([`Period: ${periodLabel(r)}`]);
  ws.addRow([`Late from ${time12(r.lateThreshold)} · Produced ${niceDate(r.generatedAt.slice(0, 10))} at ${time12(r.generatedAt.slice(11))} (${r.timezone})`]).font = {
    color: { argb: 'FF57534E' },
  };
  ws.addRow([]);
  for (let i = 1; i <= 4; i++) ws.mergeCells(i, 1, i, columns);
}

function tableHead(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.alignment = { vertical: 'middle' };
  row.height = 20;
  row.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: DARK } };
  });
}

function colourStatus(cell: ExcelJS.Cell, key: keyof typeof STATUS_COLOUR) {
  const c = STATUS_COLOUR[key];
  cell.font = { color: { argb: 'FF' + c.text }, bold: true };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + c.fill } };
}

export async function reportToExcel(r: Report): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Unit Attendance';
  wb.created = new Date();

  // ---- Summary ----
  const s = wb.addWorksheet('Summary', { views: [{ state: 'frozen', ySplit: 6 }] });
  const sumCols = ['Staff ID', 'Name', 'Department', 'Role', 'Working days', 'Present', 'Late', 'Absent', 'On leave', 'Attendance %', 'Hours worked', 'Average arrival', 'Extra days'];
  header(s, r, sumCols.length);
  tableHead(s.addRow(sumCols));
  for (const p of r.people) {
    const m = p.summary;
    const row = s.addRow([
      p.staffNumber,
      p.fullName,
      p.unitName ?? '',
      p.role === 'UNIT_HEAD' ? 'Unit head' : 'Staff',
      m.workingDays,
      m.present,
      m.late,
      m.absent,
      m.onLeave,
      m.attendanceRate == null ? '' : m.attendanceRate / 100,
      hours(m.totalMinutes),
      time12(m.averageArrival),
      m.extraDays,
    ]);
    row.getCell(10).numFmt = '0.0%';
    if (m.absent > 0) colourStatus(row.getCell(8), 'ABSENT');
    if (m.late > 0) colourStatus(row.getCell(7), 'LATE');
  }
  const t = r.totals;
  const totalRow = s.addRow(['', `Everyone (${t.people})`, '', '', t.workingDays, t.present, t.late, t.absent, t.onLeave, t.attendanceRate == null ? '' : t.attendanceRate / 100, hours(t.totalMinutes), '', '']);
  totalRow.font = { bold: true };
  totalRow.getCell(10).numFmt = '0.0%';
  totalRow.eachCell((c) => (c.border = { top: { style: 'thin', color: { argb: AMBER } } }));
  s.addRow([]);
  s.addRow(['Attendance % = days present or late ÷ working days they were expected. Leave, holidays and weekends are not counted against anyone.']).font = {
    italic: true,
    color: { argb: 'FF57534E' },
  };
  [11, 24, 20, 11, 14, 10, 8, 9, 10, 14, 13, 16, 11].forEach((w, i) => (s.getColumn(i + 1).width = w));

  // ---- Daily detail ----
  const d = wb.addWorksheet('Daily detail', { views: [{ state: 'frozen', ySplit: 6 }] });
  const dayCols = ['Date', 'Staff ID', 'Name', 'Department', 'Status', 'Clock in', 'Clock out', 'Hours', 'Note'];
  header(d, r, dayCols.length);
  tableHead(d.addRow(dayCols));
  for (const day of r.days) {
    for (const p of r.people) {
      const pd = p.days[day.date];
      if (!pd) continue;
      // Leave out quiet weekends: nobody expected and nobody came.
      if (!day.working && !day.holidayName && !pd.arrival && pd.status !== 'ON_LEAVE') continue;
      const note = [day.holidayName ?? (!day.working ? 'Not a working day' : ''), pd.correction != null ? `Corrected by admin: ${pd.correction}` : ''].filter(Boolean).join(' · ');
      const row = d.addRow([niceDay(day.date, day.weekday), p.staffNumber, p.fullName, p.unitName ?? '', dayLabel(pd), time12(pd.clockIn), time12(pd.clockOut), hours(pd.workedMinutes), note]);
      colourStatus(row.getCell(5), dayColourKey(pd));
    }
  }
  [17, 11, 24, 20, 22, 11, 11, 8, 40].forEach((w, i) => (d.getColumn(i + 1).width = w));

  for (const ws of [s, d]) {
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '6:6' };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
