import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool } from './db.js';
import { runMigrations } from './migrate.js';

const config = loadConfig();
const db = createPool(config.DATABASE_URL);
const app = await buildApp(config, db);

try {
  if (config.RUN_MIGRATIONS) {
    const applied = await runMigrations(db, (message) => app.log.info(message));
    if (applied.length > 0) app.log.info({ applied }, 'Migraciones aplicadas');
  }
  await app.listen({ host: config.HOST, port: config.PORT });
} catch (error) {
  app.log.error(error);
  await app.close().catch(() => undefined);
  process.exit(1);
}

let closing = false;
async function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  app.log.info(`${signal} recibido, cerrando…`);
  await app.close();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
