// Runs the project's own copy of PostgreSQL for development and testing.
// Its files live in backend/.pgdata. In production USE_EMBEDDED_DB=false and DATABASE_URL points at the bank's server.
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, connectionDetails, embeddedEnabled, portInUse } from './config.js';

export { embeddedEnabled };

/**
 * Makes sure the built-in database is running.
 * Returns a handle if this call started it (so the caller can stop it again),
 * or null if it was already running or the built-in database is switched off.
 */
export async function ensureEmbeddedDb(): Promise<EmbeddedPostgres | null> {
  if (!embeddedEnabled()) return null;
  const { user, password, port, database } = connectionDetails();
  if (await portInUse(port)) return null; // already running (e.g. `npm run db:start` in another terminal)

  const pg = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    user,
    password,
    port,
    persistent: true,
    // UTF-8 so every name can be stored, including letters like Ɛ and Ɔ. (Without this, Windows picks an old character set.)
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: () => {},
    onError: (msg) => { if (process.env.DEBUG_DB) console.error(msg); },
  });

  if (!fs.existsSync(path.join(DATA_DIR, 'PG_VERSION'))) {
    console.log('Creating the built-in database for the first time (this happens once)...');
    await pg.initialise();
  }

  // If the database was stopped abruptly (window closed, computer restarted), it leaves its "I'm running" marker
  // behind. Nothing is answering on the port (checked above), so the marker is stale: remove it, or PostgreSQL may
  // refuse to start, thinking another copy is still running.
  const lockFile = path.join(DATA_DIR, 'postmaster.pid');
  if (fs.existsSync(lockFile)) fs.rmSync(lockFile);

  await pg.start();
  if (!(await portInUse(port))) {
    throw new Error('The built-in database did not start. Run `npm run db:start` to see why, or set DEBUG_DB=1 for details.');
  }
  const client = pg.getPgClient();
  await client.connect();
  try {
    const found = await client.query('SELECT pg_encoding_to_char(encoding) AS enc FROM pg_database WHERE datname = $1', [database]);
    if (found.rowCount === 0) {
      await client.query(`CREATE DATABASE "${database.replace(/"/g, '""')}" ENCODING 'UTF8' TEMPLATE template0 LC_COLLATE 'C' LC_CTYPE 'C'`);
    }
  } finally {
    await client.end();
  }
  return pg;
}
