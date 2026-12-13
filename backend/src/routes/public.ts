import { Router } from 'express';
import { getSettings } from '../settings.js';

export const publicRouter = Router();

/** GET /api/public/info - what the login page shows before anyone logs in. Nothing private. */
publicRouter.get('/info', async (_req, res) => {
  const s = await getSettings();
  res.json({ bankName: s.bankName });
});
