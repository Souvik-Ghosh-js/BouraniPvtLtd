// LOCAL DEV MODE ONLY (DB_MODE=local).
// Starts a throwaway embedded MySQL via `mysql-memory-server`, applies schema.sql,
// restores JSON snapshots from backend/local-data/ (or base-seeds on first run),
// and saves snapshots back on change / every 60s / on shutdown.
// Production (DB_MODE=mysql, the default) never imports this module.
import { config } from '../config.js';
import { applySchema } from '../../db/lib/schema.js';
import { snapshotExists, restoreSnapshot, flushSnapshot, startPeriodicSave, DATA_DIR } from './snapshot.js';

let server = null;
let stopping = false;

export async function startLocalDb({ autoSeed = true, signals = true } = {}) {
  if (server) return server;
  const { createDB } = await import('mysql-memory-server');
  console.log('[localdb] starting embedded MySQL (first run downloads a MySQL binary, please wait)...');
  server = await createDB({
    version: process.env.LOCAL_MYSQL_VERSION || '8.4.x',
    dbName: config.db.database || 'bourani',
    logLevel: 'ERROR',
    downloadBinaryOnce: true,
    xEnabled: 'OFF',
  });
  // Point the app at the embedded server BEFORE the pool is created (db.js creates it lazily).
  config.db.host = '127.0.0.1';
  config.db.port = server.port;
  config.db.user = server.username;
  config.db.password = '';
  config.db.database = server.dbName;
  console.log(`[localdb] MySQL ${server.mysql.version} on 127.0.0.1:${server.port} (db "${server.dbName}")`);

  await applySchema(config.db);

  if (snapshotExists()) {
    const n = await restoreSnapshot();
    console.log(`[localdb] restored ${n} rows from ${DATA_DIR}`);
    // Ensure older snapshots without exchange_status mark EXCHANGE notes as PENDING.
    const { query } = await import('../db.js');
    await query("UPDATE vendor_returns SET exchange_status = 'PENDING' WHERE type = 'EXCHANGE' AND exchange_status = 'NOT_APPLICABLE'");
  } else if (autoSeed) {
    const { runBaseSeed } = await import('../../db/lib/baseSeed.js');
    await runBaseSeed({ log: (m) => console.log(m) });
    await flushSnapshot({ force: true });
    console.log(`[localdb] no snapshot found — base seed applied and saved to ${DATA_DIR}`);
  }

  startPeriodicSave();
  if (signals) {
    const onSignal = (sig) => {
      console.log(`[localdb] ${sig} received — saving snapshot and stopping embedded MySQL...`);
      stopLocalDb()
        .catch((e) => console.error('[localdb] shutdown error:', e.message))
        .finally(() => process.exit(0));
    };
    process.once('SIGINT', onSignal);
    process.once('SIGTERM', onSignal);
  }
  return server;
}

/** Save the snapshot, close the pool and stop the embedded server. */
export async function stopLocalDb({ save = true } = {}) {
  if (!server || stopping) return;
  stopping = true;
  if (save) await flushSnapshot({ force: true });
  const { closeDb } = await import('../db.js');
  await closeDb();
  await server.stop().catch(() => {});
  server = null;
  stopping = false;
  console.log('[localdb] stopped');
}
