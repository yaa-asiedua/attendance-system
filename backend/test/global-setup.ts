// Runs once before all the tests: makes sure the separate test database exists (UTF-8) and has the current tables.
// It never drops anything. Each test file then empties the tables it uses (see resetData in helpers.ts), and
// test-db.ts guarantees that only a database whose name ends in "_test" is ever used.
import { execSync } from 'node:child_process';
import pg from 'pg';
import { testDatabaseUrl } from './test-db.js';

async function ensureTestDatabase(url: string) {
  const target = new URL(url);
  const name = decodeURIComponent(target.pathname.slice(1));
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    const found = await client.query('SELECT pg_encoding_to_char(encoding) AS enc FROM pg_database WHERE datname = $1', [name]);
    if (found.rowCount === 0) {
      await client.query(`CREATE DATABASE "${name.replace(/"/g, '""')}" ENCODING 'UTF8' TEMPLATE template0 LC_COLLATE 'C' LC_CTYPE 'C'`);
    } else if (found.rows[0].enc !== 'UTF8') {
      throw new Error(`The test database "${name}" uses the ${found.rows[0].enc} character set, not UTF8. Delete it and run the tests again.`);
    }
  } finally {
    await client.end();
  }
}

export default async function setup() {
  const url = testDatabaseUrl();
  process.env.DATABASE_URL = url;
  const { embeddedEnabled } = await import('../src/db/config.js');
  const db = embeddedEnabled() ? await (await import('../src/db/embedded.js')).ensureEmbeddedDb() : null;
  await ensureTestDatabase(url);
  // Bring the test database's tables up to the current design (adds anything missing; deletes nothing).
  execSync('npx prisma migrate deploy', { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  return async () => {
    if (db) await db.stop();
  };
}
