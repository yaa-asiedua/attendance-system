import { Router, type Request } from 'express';
import { requireRole } from '../auth/middleware.js';
import { HttpError } from '../http/errors.js';
import { isValidYmd } from '../attendance/day.js';
import { buildReport } from '../reports/range.js';
import { reportToExcel } from '../reports/excel.js';
import { reportToPdf } from '../reports/pdf.js';
import { fileBase } from '../reports/labels.js';
import { unitScope } from './scope.js';

export const reportsRouter = Router();

/** Reads ?from=&to= (and the unit the person may see). */
function reportFor(req: Request) {
  const { from, to } = req.query;
  if (!isValidYmd(from) || !isValidYmd(to)) throw new HttpError(400, 'Please choose a valid start and end date.', 'INVALID_INPUT');
  return buildReport(from, to, unitScope(req));
}

/** GET /api/reports?from=&to=&unitId= - the report as data, for the Reports page. */
reportsRouter.get('/', ...requireRole('ADMIN', 'UNIT_HEAD'), async (req, res) => {
  res.json(await reportFor(req));
});

/** GET /api/reports/excel?... - download as an Excel file. */
reportsRouter.get('/excel', ...requireRole('ADMIN', 'UNIT_HEAD'), async (req, res) => {
  const r = await reportFor(req);
  const file = await reportToExcel(r);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${fileBase(r)}.xlsx"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(file);
});

/** GET /api/reports/pdf?... - download as a PDF. */
reportsRouter.get('/pdf', ...requireRole('ADMIN', 'UNIT_HEAD'), async (req, res) => {
  const r = await reportFor(req);
  const file = await reportToPdf(r);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileBase(r)}.pdf"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(file);
});
