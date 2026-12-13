// `npm run db:setup`  - creates/updates the database tables and loads the demo data. Safe to run again.
//                       On a production server (NODE_ENV=production) it only updates the tables: no demo data.
// `npm run db:reset`  - wipes everything first, then does the same. Development only.
import { ensureEmbeddedDb } from '../src/db/embedded.js';
import { run } from './run.js';
import { showDatabase } from './db-show.js';

const production = process.env.NODE_ENV === 'production';
const reset = process.argv.includes('--reset');
if (reset && production) {
  console.error('db:reset wipes everything, so it is not allowed on a production server.');
  process.exit(1);
}
const pg = await ensureEmbeddedDb();
try {
  run('npx', ['prisma', 'generate']);
  if (reset) run('npx', ['prisma', 'migrate', 'reset', '--force', '--skip-seed']);
  else run('npx', ['prisma', 'migrate', 'deploy']);
  if (production) {
    console.log('\nTables are up to date. (No demo data on a production server. First admin: npm run create-admin -- ADM001 "Full Name")');
  } else {
    run('npx', ['prisma', 'db', 'seed']);
    await showDatabase();
  }
} finally {
  if (pg) await pg.stop();
}
