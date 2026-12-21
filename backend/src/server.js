import { config, validateProductionConfig } from './config.js';
import { initDb, pingDb, closeDb } from './db.js';
import app from './app.js';

async function main() {
  validateProductionConfig();
  await initDb(); // no-op in mysql mode; starts embedded MySQL + restores snapshot in local mode
  const server = app.listen(config.port, async () => {
    const dbOk = await pingDb();
    console.log(
      `[server] Bourani API listening on :${config.port} (mode=${config.dbMode}, env=${config.env}, db=${dbOk ? 'connected' : 'UNREACHABLE'})`,
    );
  });

  if (config.dbMode !== 'local') {
    // In local mode, src/localdb installs its own handlers (save snapshot + stop embedded MySQL).
    const shutdown = (sig) => {
      console.log(`[server] ${sig} received, shutting down...`);
      server.close(() => {
        closeDb().finally(() => process.exit(0));
      });
      setTimeout(() => process.exit(0), 10000).unref();
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  }
}

main().catch((err) => {
  console.error('[server] failed to start:', err);
  process.exit(1);
});
