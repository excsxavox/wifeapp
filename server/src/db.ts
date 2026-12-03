import pg from 'pg';

// numeric(12,2) -> number (los importes caben de sobra en un double).
pg.types.setTypeParser(1700, (value) => Number.parseFloat(value));
// bigint (COUNT) -> number.
pg.types.setTypeParser(20, (value) => Number.parseInt(value, 10));
// date -> 'YYYY-MM-DD' (sin convertir a Date/zona horaria).
pg.types.setTypeParser(1082, (value) => value);

export type Db = pg.Pool;

export function createPool(connectionString: string): Db {
  return new pg.Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
}

/** Ejecuta `fn` dentro de una transacción (COMMIT si va bien, ROLLBACK si lanza). */
export async function withTransaction<T>(
  db: Db,
  fn: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
