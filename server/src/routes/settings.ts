import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { withTransaction } from '../db.js';
import { parse } from '../lib/errors.js';

type Codec = {
  schema: z.ZodType;
  fallback: unknown;
  decode: (stored: string) => unknown;
};

const text = (schema: z.ZodType, fallback: string | null): Codec => ({
  schema,
  fallback,
  decode: (stored) => stored,
});
const integer = (schema: z.ZodType, fallback: number): Codec => ({
  schema,
  fallback,
  decode: (stored) => Number(stored),
});

/**
 * Preferencias que viajan al servidor. El código de emergencia NO está aquí:
 * se queda cifrado en el dispositivo.
 */
const CODECS: Record<string, Codec> = {
  monthlyResetDay: integer(z.number().int().min(1).max(28), 1),
  currency: text(z.string().regex(/^[A-Z]{3}$/, 'Usa un código de 3 letras, como USD'), 'USD'),
  userRole: text(z.enum(['esposa', 'esposo']), 'esposo'),
  companionRole: text(z.enum(['esposa', 'esposo']), 'esposa'),
  avatarSource: text(z.enum(['pixel', 'adult', 'disney', 'photo']), 'disney'),
  kdaTier: text(z.string().min(1).max(40), 'Hierro'),
  kdaProgressMonths: integer(z.number().int().min(0).max(1000), 0),
  kdaLastSettledPeriod: text(z.string().min(1).max(100), null),
};

// null = restablecer al valor por defecto.
const updateSchema = z
  .object(
    Object.fromEntries(
      Object.entries(CODECS).map(([key, codec]) => [key, codec.schema.nullable().optional()])
    )
  )
  .strict();

export function registerSettingsRoutes(app: FastifyInstance) {
  async function readSettings(userId: string) {
    const { rows } = await app.db.query<{ key: string; value: string }>(
      'SELECT key, value FROM user_settings WHERE user_id = $1',
      [userId]
    );
    const stored = new Map(rows.map((row) => [row.key, row.value]));
    return Object.fromEntries(
      Object.entries(CODECS).map(([key, codec]) => {
        const value = stored.get(key);
        return [key, value === undefined ? codec.fallback : codec.decode(value)];
      })
    );
  }

  app.get('/v1/settings', async (request) => readSettings(request.user.sub));

  app.put('/v1/settings', async (request) => {
    const body = parse(updateSchema, request.body) as Record<string, unknown>;
    const userId = request.user.sub;

    await withTransaction(app.db, async (client) => {
      for (const [key, value] of Object.entries(body)) {
        if (value === undefined) continue;
        if (value === null) {
          await client.query('DELETE FROM user_settings WHERE user_id = $1 AND key = $2', [
            userId,
            key,
          ]);
        } else {
          await client.query(
            `INSERT INTO user_settings (user_id, key, value) VALUES ($1, $2, $3)
             ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value`,
            [userId, key, String(value)]
          );
        }
      }
    });
    return readSettings(userId);
  });
}
