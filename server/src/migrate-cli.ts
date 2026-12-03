import { loadConfig } from './config.js';
import { createPool } from './db.js';
import { runMigrations } from './migrate.js';

const config = loadConfig();
const db = createPool(config.DATABASE_URL);

try {
  const applied = await runMigrations(db, (message) => console.log(message));
  console.log(
    applied.length > 0
      ? `Migraciones aplicadas: ${applied.join(', ')}`
      : 'La base de datos ya está al día.'
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.end();
}
