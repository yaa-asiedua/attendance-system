import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { config } from './config.js';
import { errorHandler, HttpError } from './http/errors.js';
import { attachAuth } from './auth/middleware.js';
import { authRouter } from './routes/auth.js';
import { staffRouter } from './routes/staff.js';
import { clockRouter } from './routes/clock.js';
import { publicRouter } from './routes/public.js';
import { dashboardRouter } from './routes/dashboard.js';
import { unitsRouter } from './routes/units.js';
import { leaveRouter, holidaysRouter } from './routes/leave.js';
import { reportsRouter } from './routes/reports.js';
import { emailsRouter } from './routes/emails.js';
import { attendanceRouter } from './routes/attendance.js';
import { auditRouter } from './routes/audit.js';
import { settingsRouter } from './routes/settings.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  app.use(
    helmet({
      // "Always use https" only on the real (https) server; on a test computer over plain Wi-Fi it would break the page.
      contentSecurityPolicy: { directives: { upgradeInsecureRequests: config.isProduction ? [] : null } },
    })
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(attachAuth);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });
  app.use('/api/public', publicRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/clock', clockRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/units', unitsRouter);
  app.use('/api/leave', leaveRouter);
  app.use('/api/holidays', holidaysRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/emails', emailsRouter);
  app.use('/api/attendance', attendanceRouter);
  app.use('/api/audit', auditRouter);

  app.use('/api', (_req, _res) => {
    throw new HttpError(404, 'Not found.', 'NOT_FOUND');
  });
  serveScreens(app);
  app.use(errorHandler);
  return app;
}

/**
 * In everyday use, the server also hands out the finished screens (made with `npm run build`), so the whole
 * system is one program on one address. During development the screens come from Vite instead (`npm run dev`).
 */
function serveScreens(app: express.Express) {
  const dist = process.env.FRONTEND_DIST
    ? path.resolve(process.env.FRONTEND_DIST)
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../frontend/dist');
  const indexHtml = path.join(dist, 'index.html');
  if (!fs.existsSync(indexHtml)) return;
  // Built files have a fingerprint in their name, so browsers may keep them; index.html is always checked afresh.
  app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y' }), (_req, res) => {
    res.status(404).end();
  });
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexHtml);
  });
}
