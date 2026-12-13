// `npm run db:start` - keeps the built-in database running until you press Ctrl+C.
import { ensureEmbeddedDb, embeddedEnabled } from '../src/db/embedded.js';

if (!embeddedEnabled()) {
  console.log('USE_EMBEDDED_DB is false, so the bank database in DATABASE_URL is used instead. Nothing to start.');
} else {
  const pg = await ensureEmbeddedDb();
  if (!pg) {
    console.log('The database is already running.');
  } else {
    console.log('Database is running. Leave this window open. Press Ctrl+C to stop it.');
    const keepAlive = setInterval(() => {}, 1 << 30);
    let stopping = false;
    const stop = async () => {
      if (stopping) return;
      stopping = true;
      console.log('\nStopping the database...');
      await pg.stop();
      clearInterval(keepAlive);
      console.log('Database stopped.');
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  }
}
