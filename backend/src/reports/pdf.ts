// The PDF download. One day: everyone's times and status. A longer period: one summary line per person.
import PDFDocument from 'pdfkit';
import type { Report } from './range.js';
import { STATUS_COLOUR, dayColourKey, dayLabel, niceDate, periodLabel, reportTitle, time12 } from './labels.js';

const DARK = '#292524';
const AMBER = '#F59E0B';
const MUTED = '#57534E';
const LINE = '#E7E5E4';
const MARGIN = 36;

interface Col {
  title: string;
  width: number;
  align?: 'left' | 'right' | 'center';
}
interface Cell {
  text: string;
  colour?: { text: string; fill: string };
  bold?: boolean;
}

export function reportToPdf(r: Report): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: MARGIN, bufferPages: true, info: { Title: `${reportTitle(r)} – ${periodLabel(r)}`, Author: r.bankName } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const width = doc.page.width - MARGIN * 2;
  const bottom = () => doc.page.height - MARGIN - 20;

  // ---- Heading ----
  doc.rect(0, 0, doc.page.width, 8).fill(AMBER);
  doc.fillColor(DARK).font('Helvetica-Bold').fontSize(18).text(r.bankName, MARGIN, MARGIN);
  doc.font('Helvetica-Bold').fontSize(13).text(`${reportTitle(r)} · ${r.unitName ?? 'All departments'}`);
  doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(`${periodLabel(r)}  ·  Late from ${time12(r.lateThreshold)}  ·  Produced ${niceDate(r.generatedAt.slice(0, 10))} at ${time12(r.generatedAt.slice(11))}`);
  doc.moveDown(0.8);

  // ---- Totals ----
  const t = r.totals;
  const tiles: [string, string][] =
    r.from === r.to
      ? [
          ['Staff', String(t.people)],
          ['Present', String(t.present)],
          ['Late', String(t.late)],
          ['Absent', String(t.absent)],
          ['On leave', String(t.onLeave)],
          ['Attendance', t.attendanceRate == null ? '–' : `${t.attendanceRate}%`],
        ]
      : [
          ['Staff', String(t.people)],
          ['Working days', String(t.workingDays)],
          ['Days present', String(t.present)],
          ['Days late', String(t.late)],
          ['Days absent', String(t.absent)],
          ['Attendance', t.attendanceRate == null ? '–' : `${t.attendanceRate}%`],
        ];
  const tileW = (width - 10 * (tiles.length - 1)) / tiles.length;
  const tileY = doc.y;
  tiles.forEach(([label, value], i) => {
    const x = MARGIN + i * (tileW + 10);
    doc.roundedRect(x, tileY, tileW, 46, 6).lineWidth(1).strokeColor(LINE).stroke();
    doc.fillColor(MUTED).font('Helvetica').fontSize(9).text(label, x + 10, tileY + 8, { width: tileW - 20 });
    doc.fillColor(DARK).font('Helvetica-Bold').fontSize(16).text(value, x + 10, tileY + 22, { width: tileW - 20 });
  });
  doc.y = tileY + 62;

  // ---- Table ----
  let cols: Col[];
  let rows: Cell[][];
  if (r.from === r.to) {
    const day = r.days[0];
    if (day?.holidayName) note(doc, `Public holiday: ${day.holidayName}. Nobody is marked absent.`);
    else if (day && !day.working) note(doc, 'Not a working day, so nobody is marked absent.');
    cols = [
      { title: 'Name', width: 0.22 },
      { title: 'Staff ID', width: 0.1 },
      { title: 'Department', width: 0.18 },
      { title: 'Status', width: 0.2 },
      { title: 'Clock in', width: 0.1 },
      { title: 'Clock out', width: 0.1 },
      { title: 'Hours', width: 0.1, align: 'right' },
    ];
    rows = r.people.map((p) => {
      const d = p.days[r.from];
      return [
        { text: p.fullName + (p.role === 'UNIT_HEAD' ? ' (unit head)' : ''), bold: true },
        { text: p.staffNumber },
        { text: p.unitName ?? '' },
        { text: dayLabel(d), colour: STATUS_COLOUR[dayColourKey(d)] },
        { text: time12(d.clockIn) || '–' },
        { text: time12(d.clockOut) || '–' },
        { text: d.workedMinutes == null ? '–' : `${Math.floor(d.workedMinutes / 60)}h ${d.workedMinutes % 60}m` },
      ];
    });
  } else {
    cols = [
      { title: 'Name', width: 0.18 },
      { title: 'Staff ID', width: 0.08 },
      { title: 'Department', width: 0.14 },
      { title: 'Days', width: 0.07, align: 'right' },
      { title: 'Present', width: 0.07, align: 'right' },
      { title: 'Late', width: 0.06, align: 'right' },
      { title: 'Absent', width: 0.07, align: 'right' },
      { title: 'Leave', width: 0.06, align: 'right' },
      { title: 'Attendance', width: 0.09, align: 'right' },
      { title: 'Hours', width: 0.08, align: 'right' },
      { title: 'Avg arrival', width: 0.1, align: 'right' },
    ];
    rows = r.people.map((p) => {
      const m = p.summary;
      return [
        { text: p.fullName + (p.role === 'UNIT_HEAD' ? ' (unit head)' : ''), bold: true },
        { text: p.staffNumber },
        { text: p.unitName ?? '' },
        { text: String(m.workingDays) },
        { text: String(m.present) },
        { text: String(m.late), colour: m.late ? STATUS_COLOUR.LATE : undefined },
        { text: String(m.absent), colour: m.absent ? STATUS_COLOUR.ABSENT : undefined },
        { text: String(m.onLeave) },
        { text: m.attendanceRate == null ? '–' : `${m.attendanceRate}%`, bold: true },
        { text: m.totalLabel },
        { text: time12(m.averageArrival) || '–' },
      ];
    });
  }

  const xs: number[] = [];
  let x = MARGIN;
  for (const c of cols) {
    xs.push(x);
    x += c.width * width;
  }
  const rowH = 22;
  const drawHead = () => {
    const y = doc.y;
    doc.rect(MARGIN, y, width, rowH).fill(DARK);
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#FFFFFF');
    cols.forEach((c, i) => doc.text(c.title, xs[i] + 6, y + 7, { width: c.width * width - 12, align: c.align ?? 'left', lineBreak: false }));
    doc.y = y + rowH;
  };
  drawHead();
  if (rows.length === 0) {
    doc.font('Helvetica').fontSize(10).fillColor(MUTED).text('No staff in this department.', MARGIN, doc.y + 10);
  }
  rows.forEach((row, ri) => {
    if (doc.y + rowH > bottom()) {
      doc.addPage();
      doc.y = MARGIN;
      drawHead();
    }
    const y = doc.y;
    if (ri % 2 === 1) doc.rect(MARGIN, y, width, rowH).fill('#FAFAF9');
    row.forEach((cell, i) => {
      const w = cols[i].width * width - 12;
      if (cell.colour) {
        doc.font('Helvetica-Bold').fontSize(9);
        const tw = Math.min(doc.widthOfString(cell.text) + 12, w + 6);
        const bx = cols[i].align === 'right' ? xs[i] + cols[i].width * width - 3 - tw : xs[i] + 3;
        doc.roundedRect(bx, y + 4, tw, rowH - 8, 7).fill('#' + cell.colour.fill);
        doc.fillColor('#' + cell.colour.text).text(cell.text, bx + 6, y + 7, { width: tw - 12, align: 'left', lineBreak: false, ellipsis: true });
      } else {
        doc.font(cell.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor(DARK);
        doc.text(cell.text, xs[i] + 6, y + 7, { width: w, align: cols[i].align ?? 'left', lineBreak: false, ellipsis: true });
      }
    });
    doc.moveTo(MARGIN, y + rowH).lineTo(MARGIN + width, y + rowH).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.y = y + rowH;
  });

  if (r.from !== r.to) {
    if (doc.y + 30 > bottom()) doc.addPage();
    doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(MUTED).text(
      'Attendance = days present or late ÷ working days the person was expected. Leave, public holidays and weekends are not counted against anyone. The Excel file has the day-by-day detail.',
      MARGIN,
      doc.y + 10,
      { width }
    );
  }

  // ---- Page numbers ----
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    doc.page.margins.bottom = 0; // so writing the footer doesn't start a new page
    doc.font('Helvetica').fontSize(8).fillColor(MUTED);
    doc.text(`${r.bankName} · Unit Attendance · Page ${i + 1} of ${range.count}`, MARGIN, doc.page.height - MARGIN - 6, { width, align: 'center', lineBreak: false });
  }
  doc.end();
  return done;
}

function note(doc: PDFKit.PDFDocument, text: string) {
  doc.font('Helvetica').fontSize(10).fillColor('#5B21B6').text(text, MARGIN, doc.y);
  doc.moveDown(0.6);
}
