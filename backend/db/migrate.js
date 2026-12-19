// npm run migrate — creates the database (if missing) and applies db/schema.sql (idempotent).
import { config } from '../src/config.js';
import { applySchema } from './lib/schema.js';

async function main() {
  if (config.dbMode === 'local') {
    // Local mode: starting the embedded DB already applies the schema and restores the snapshot.
    const { startLocalDb, stopLocalDb } = await import('../src/localdb/index.js');
    await startLocalDb({ signals: false });
    await stopLocalDb({ save: true });
    console.log('[migrate] local embedded database schema applied');
    return;
  }
  await applySchema(config.db);
  console.log(`[migrate] schema applied to ${config.db.user}@${config.db.host}:${config.db.port}/${config.db.database}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[migrate] failed:', err.message);
    process.exit(1);
  });
