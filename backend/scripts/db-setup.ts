// `npm run db:setup`  - creates/updates the database tables and loads the demo data. Safe to run again.
//                       On a production server (NODE_ENV=production) it only updates the tables: no demo data,
//                       unless it is a demo site (DEMO_SITE=true, set in render.yaml).
// `npm run db:reset`  - wipes everything first, then does the same. Development only.
import { embeddedEnabled } from '../src/db/config.js';
import { run } from './run.js';
import { showDatabase } from './db-show.js';

const production = process.env.NODE_ENV === 'production';
const demoSite = process.env.DEMO_SITE === 'true';
const reset = process.argv.includes('--reset');
if (reset && production) {
  console.error('db:reset wipes everything, so it is not allowed on a production server.');
  process.exit(1);
}
// The built-in database is only loaded when it's switched on (not on a hosting service or the bank's server).
const pg = embeddedEnabled() ? await (await import('../src/db/embedded.js')).ensureEmbeddedDb() : null;
try {
  run('npx', ['prisma', 'generate']);
  if (reset) run('npx', ['prisma', 'migrate', 'reset', '--force', '--skip-seed']);
  else run('npx', ['prisma', 'migrate', 'deploy']);
  if (production && !demoSite) {
    console.log('\nTables are up to date. (No demo data on a production server. First admin: npm run create-admin -- ADM001 "Full Name")');
  } else {
    run('npx', ['prisma', 'db', 'seed']);
    await showDatabase();
  }
} finally {
  if (pg) await pg.stop();
}
