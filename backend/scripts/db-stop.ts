// `npm run db:stop` - shuts the built-in database down properly
// (useful if its window was closed instead of pressing Ctrl+C).
import { DATA_DIR, connectionDetails, embeddedEnabled, portInUse } from '../src/db/config.js';
import { run } from './run.js';

if (!embeddedEnabled()) {
  console.log('USE_EMBEDDED_DB is false: the bank database is managed by bank IT, not by this project.');
} else if (!(await portInUse(connectionDetails().port))) {
  console.log('The database is not running.');
} else {
  const pkg = `@embedded-postgres/${process.platform === 'win32' ? 'windows' : process.platform}-${process.arch}`;
  const { pg_ctl } = (await import(pkg)) as { pg_ctl: string };
  run(`"${pg_ctl}"`, ['stop', '-D', `"${DATA_DIR}"`, '-m', 'fast']);
  console.log('Database stopped.');
}
