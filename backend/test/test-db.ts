// Which database the tests use. Always a separate one whose name ends in "_test", so a mistake can never wipe real data.
import 'dotenv/config';

export function testDatabaseUrl(): string {
  const raw = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
  if (!raw) throw new Error('DATABASE_URL is missing. Copy backend/.env.example to backend/.env first.');
  const u = new URL(raw);
  if (!process.env.TEST_DATABASE_URL) u.pathname = `${u.pathname.replace(/^\//, '').replace(/_test$/, '')}_test`;
  if (!u.pathname.endsWith('_test')) throw new Error('The test database name must end in "_test".');
  return u.toString();
}
