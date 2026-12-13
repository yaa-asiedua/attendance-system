import { defineConfig } from 'vitest/config';
import { testDatabaseUrl } from './test/test-db.js';

// `npm test` - the automated checks. They use their own database (uams_test), never the normal one.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    env: {
      DATABASE_URL: testDatabaseUrl(),
      // Emails are never really sent by the tests.
      SMTP_HOST: '',
      TZ: 'UTC',
    },
    // One file at a time: they share the test database.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
