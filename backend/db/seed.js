// npm run seed — idempotent base seed (settings, categories, price slabs, WH01, admin user).
import { config } from '../src/config.js';
import { initDb, closeDb } from '../src/db.js';
import { runBaseSeed } from './lib/baseSeed.js';

async function main() {
  await initDb();
  await runBaseSeed();
  if (config.dbMode === 'local') {
    const { stopLocalDb } = await import('../src/localdb/index.js');
    await stopLocalDb({ save: true });
  } else {
    await closeDb();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[seed] failed:', err);
    process.exit(1);
  });
