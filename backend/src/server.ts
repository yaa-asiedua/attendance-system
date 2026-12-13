// `npm run dev` (development, restarts on code changes) or `npm start`.
import { config } from './config.js';
import { embeddedEnabled } from './db/config.js';
import { prisma } from './db/prisma.js';
import { deleteOldSessions } from './auth/sessions.js';
import { createApp } from './app.js';
import { startEmailSchedule, stopEmailSchedule } from './email/scheduler.js';
import { emailMode } from './email/transport.js';

// The built-in database is a development tool; in production it isn't installed or loaded at all.
const pg = embeddedEnabled() ? await (await import('./db/embedded.js')).ensureEmbeddedDb() : null;
await prisma.$connect();

// The database must store text as UTF-8, or names with letters like Ɛ and Ɔ can't be saved.
const [{ enc }] = await prisma.$queryRaw<{ enc: string }[]>`SELECT pg_encoding_to_char(encoding) AS enc FROM pg_database WHERE datname = current_database()`;
if (enc !== 'UTF8') {
  console.error(
    `\nThe database uses the "${enc}" character set, but this system needs UTF8 (so every name can be stored).\n` +
      (pg || process.env.USE_EMBEDDED_DB !== 'false'
        ? 'For the built-in database: stop the system, delete the backend/.pgdata folder, then run `npm run setup` in the main folder.\n'
        : "Ask the bank's IT team to create the database with ENCODING 'UTF8'.\n")
  );
  await prisma.$disconnect();
  if (pg) await pg.stop();
  process.exit(1);
}

const server = createApp().listen(config.port, () => {
  console.log(`UAMS server running at http://localhost:${config.port}`);
});

const cleanup = () => deleteOldSessions().catch((e) => console.error('Session cleanup failed:', e));
await cleanup();
const cleanupTimer = setInterval(cleanup, 60 * 60_000);

// The morning and closing emails. Checks every minute; also catches up on a report missed while the server was off.
startEmailSchedule();
console.log(emailMode() === 'smtp' ? 'Emails: sending through the bank email server.' : 'Emails: preview mode (no SMTP settings yet), saved in backend/.email-preview/');

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  console.log('\nStopping...');
  clearInterval(cleanupTimer);
  stopEmailSchedule();
  server.close();
  await prisma.$disconnect();
  if (pg) await pg.stop();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
