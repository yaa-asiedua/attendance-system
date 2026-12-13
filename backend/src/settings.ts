import { prisma } from './db/prisma.js';

/** The system settings (one row). Created with the default values if missing. */
export function getSettings() {
  return prisma.settings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
}
