// What the morning and closing emails say. Plain, table-based HTML with inline styles so it looks right in Outlook and Gmail.
import { attendanceForDay, weekdayOf, type DayRow } from '../attendance/day.js';
import { buildReport } from '../reports/range.js';
import { reportToExcel } from '../reports/excel.js';
import { reportToPdf } from '../reports/pdf.js';
import { STATUS_COLOUR, fileBase, niceDay, time12 } from '../reports/labels.js';
import { localTime } from '../time.js';
import type { Attachment } from './transport.js';

export type Kind = 'MORNING' | 'CLOSING';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'unit';

const LABEL: Record<DayRow['status'], string> = {
  PRESENT: 'Present',
  LATE: 'Late',
  CLOCKED_OUT: 'Clocked out',
  NOT_RECORDED: 'Not in yet',
  ABSENT: 'Absent',
  ON_LEAVE: 'On leave',
  HOLIDAY: 'Holiday',
};
function statusOf(r: DayRow): { text: string; key: keyof typeof STATUS_COLOUR } {
  if (r.status === 'CLOCKED_OUT' && r.arrival) return { text: `${LABEL[r.arrival]}, left`, key: r.arrival };
  return { text: LABEL[r.status], key: r.status };
}
// The people who need attention come first.
const ORDER: Record<DayRow['status'], number> = { ABSENT: 0, NOT_RECORDED: 0, LATE: 1, PRESENT: 2, CLOCKED_OUT: 2, ON_LEAVE: 3, HOLIDAY: 4 };

export interface BuiltEmail {
  subject: string;
  html: string;
  text: string;
  attachments: Attachment[];
  previewName: string;
}

export async function buildEmail(kind: Kind, unitId: string, unitName: string, ymd: string, now = new Date()): Promise<BuiltEmail> {
  const day = await attendanceForDay(ymd, unitId, now);
  const s = day.settings;
  const tz = s.timezone;
  const asAt = time12(localTime(now, tz).time);
  const c = day.counts;
  const morning = kind === 'MORNING';
  const title = morning ? 'Morning attendance' : 'Closing attendance';
  const dateLabel = niceDay(ymd, weekdayOf(ymd));
  const subject = `${title} – ${unitName} – ${dateLabel}`;

  const rows = [...day.rows].sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.fullName.localeCompare(b.fullName));
  const notIn = morning ? c.notRecorded : c.absent;

  const tiles: [string, number, keyof typeof STATUS_COLOUR | null][] = [
    ['Staff', c.total, null],
    ['On time', c.present, 'PRESENT'],
    ['Late', c.late, 'LATE'],
    [morning ? 'Not in yet' : 'Absent', notIn, morning ? 'NOT_RECORDED' : 'ABSENT'],
    ['On leave', c.onLeave, 'ON_LEAVE'],
  ];

  const th = 'padding:8px 10px;text-align:left;font-size:12px;color:#ffffff;background:#292524;font-weight:600';
  const td = 'padding:8px 10px;font-size:14px;border-bottom:1px solid #e7e5e4;color:#1c1917';
  const cols = morning ? ['Name', 'Staff ID', 'Status', 'Clock in'] : ['Name', 'Staff ID', 'Status', 'Clock in', 'Clock out', 'Hours'];
  const tableRows = rows
    .map((r) => {
      const st = statusOf(r);
      const col = STATUS_COLOUR[st.key];
      const cells = [
        `<td style="${td};font-weight:600">${esc(r.fullName)}${r.role === 'UNIT_HEAD' ? ' <span style="color:#78716c;font-weight:400">(unit head)</span>' : ''}</td>`,
        `<td style="${td}">${esc(r.staffNumber)}</td>`,
        `<td style="${td}"><span style="display:inline-block;padding:2px 9px;border-radius:10px;background:#${col.fill};color:#${col.text};font-weight:600;font-size:13px">${st.text}</span></td>`,
        `<td style="${td}">${time12(r.clockIn) || '–'}</td>`,
        ...(morning ? [] : [`<td style="${td}">${time12(r.clockOut) || '–'}</td>`, `<td style="${td}">${r.workedLabel ?? '–'}</td>`]),
      ];
      return `<tr>${cells.join('')}</tr>`;
    })
    .join('');

  const intro = morning
    ? `Here is who has clocked in so far today. Clocking in at ${time12(s.lateThreshold)} or later counts as late.`
    : `Here is the full day. People who didn't clock in and weren't on leave are marked absent. The Excel and PDF files are attached.`;

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(subject)}</title></head><body style="margin:0;padding:0;background:#f5f5f4;font-family:Segoe UI,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f4;padding:24px 0"><tr><td align="center">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background:#ffffff;border:1px solid #e7e5e4;border-radius:12px;overflow:hidden">
<tr><td style="background:#292524;padding:18px 24px;border-top:6px solid #F59E0B">
  <div style="color:#fcd34d;font-size:13px;font-weight:600">${esc(s.bankName)} · Unit Attendance</div>
  <div style="color:#fafaf9;font-size:21px;font-weight:700;margin-top:4px">${title} – ${esc(unitName)}</div>
  <div style="color:#d6d3d1;font-size:14px;margin-top:2px">${dateLabel} · as at ${asAt}</div>
</td></tr>
<tr><td style="padding:20px 24px 4px;font-size:14px;color:#44403c">${intro}</td></tr>
<tr><td style="padding:12px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
${tiles
  .map(
    ([label, value, key]) =>
      `<td style="padding:4px"><div style="border:1px solid #e7e5e4;border-radius:10px;padding:10px 12px"><div style="font-size:12px;color:${key ? '#' + STATUS_COLOUR[key].text : '#57534e'};font-weight:600">${label}</div><div style="font-size:24px;font-weight:700;color:#1c1917">${value}</div></div></td>`
  )
  .join('')}
</tr></table></td></tr>
<tr><td style="padding:8px 24px 20px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
<tr>${cols.map((h) => `<th style="${th}">${h}</th>`).join('')}</tr>
${tableRows || `<tr><td colspan="${cols.length}" style="${td};color:#57534e">No staff in this unit.</td></tr>`}
</table></td></tr>
<tr><td style="padding:14px 24px 20px;font-size:12px;color:#78716c;border-top:1px solid #e7e5e4">
Sent automatically by Unit Attendance. ${morning ? `The closing report follows at ${time12(s.closingReportTime)}.` : ''} Please don't reply to this email.
</td></tr>
</table></td></tr></table></body></html>`;

  const text = [
    `${s.bankName} · Unit Attendance`,
    `${title} – ${unitName} – ${dateLabel} (as at ${asAt})`,
    '',
    intro,
    '',
    tiles.map(([l, v]) => `${l}: ${v}`).join(' · '),
    '',
    ...rows.map((r) => {
      const st = statusOf(r);
      return `- ${r.fullName} (${r.staffNumber}): ${st.text}${r.clockIn ? `, in ${time12(r.clockIn)}` : ''}${!morning && r.clockOut ? `, out ${time12(r.clockOut)}` : ''}`;
    }),
    '',
    "Sent automatically by Unit Attendance. Please don't reply to this email.",
  ].join('\n');

  const attachments: Attachment[] = [];
  if (!morning) {
    const report = await buildReport(ymd, ymd, unitId, now);
    const base = fileBase(report);
    attachments.push(
      { filename: `${base}.xlsx`, content: await reportToExcel(report), contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      { filename: `${base}.pdf`, content: await reportToPdf(report), contentType: 'application/pdf' }
    );
  }

  return { subject, html, text, attachments, previewName: `${ymd}/${kind.toLowerCase()}-${slug(unitName)}` };
}
