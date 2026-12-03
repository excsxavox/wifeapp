import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { z } from 'zod';

import { withTransaction } from '../db.js';
import { HttpError, idParams, parse } from './errors.js';

type Queryable = pg.Pool | pg.PoolClient;

export type Field = { key: string; column: string };

export type Resource = {
  /** Ruta bajo /v1, p. ej. "categories". */
  path: string;
  table: string;
  fields: Field[];
  /** Campos que acepta el cliente (los obligatorios al crear van sin .optional()). */
  schema: z.ZodObject;
  orderBy: string;
  /** Filtros extra del listado: devuelve cláusulas WHERE usando `add` para los parámetros. */
  listFilters?: (query: Record<string, unknown>, add: (value: unknown) => string) => string[];
  /** Reglas de negocio previas a guardar (p. ej. la categoría debe ser del usuario). */
  validate?: (db: Queryable, userId: string, data: Record<string, unknown>) => Promise<void>;
  /** Efectos al borrar (se ejecuta en la misma transacción). */
  afterDelete?: (client: pg.PoolClient, userId: string, id: string) => Promise<void>;
};

const listQuery = z.object({
  since: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(500),
  offset: z.coerce.number().int().min(0).default(0),
});

function toJson(resource: Resource, row: Record<string, unknown>) {
  const out: Record<string, unknown> = { id: row.id };
  for (const field of resource.fields) out[field.key] = row[field.column];
  out.createdAt = row.created_at;
  out.updatedAt = row.updated_at;
  out.deletedAt = row.deleted_at;
  return out;
}

function providedEntries(resource: Resource, data: Record<string, unknown>) {
  return resource.fields
    .filter((field) => data[field.key] !== undefined)
    .map((field) => [field.column, data[field.key]] as const);
}

async function upsert(
  db: Queryable,
  resource: Resource,
  userId: string,
  id: string,
  data: Record<string, unknown>
) {
  const entries = providedEntries(resource, data);
  const columns = ['id', 'user_id', ...entries.map(([column]) => column)];
  const values = [id, userId, ...entries.map(([, value]) => value)];
  const placeholders = columns.map((_, index) => `$${index + 1}`);
  const updates = [...entries.map(([column]) => `${column} = EXCLUDED.${column}`), 'deleted_at = NULL'];

  const { rows } = await db.query(
    `INSERT INTO ${resource.table} (${columns.join(', ')})
     VALUES (${placeholders.join(', ')})
     ON CONFLICT (id) DO UPDATE SET ${updates.join(', ')}
     WHERE ${resource.table}.user_id = EXCLUDED.user_id
     RETURNING *`,
    values
  );
  const row = rows[0] as Record<string, unknown> | undefined;
  // Sin fila: el id ya existe pero pertenece a otro usuario. No revelamos más.
  if (!row) throw new HttpError(409, 'ID_IN_USE', 'Ese identificador ya está en uso');
  return toJson(resource, row);
}

export function registerResource(app: FastifyInstance, resource: Resource) {
  const base = `/v1/${resource.path}`;
  const table = resource.table;

  app.get(base, async (request) => {
    const query = request.query as Record<string, unknown>;
    const { since, limit, offset } = parse(listQuery, query);
    const params: unknown[] = [request.user.sub];
    const add = (value: unknown) => {
      params.push(value);
      return `$${params.length}`;
    };

    const where = ['user_id = $1'];
    let orderBy = resource.orderBy;
    if (since) {
      // Modo sincronización: incluye borrados (tombstones) y ordena por cambio.
      where.push(`updated_at >= ${add(since)}`);
      orderBy = 'updated_at ASC, id ASC';
    } else {
      where.push('deleted_at IS NULL');
    }
    if (resource.listFilters) where.push(...resource.listFilters(query, add));

    const { rows } = await app.db.query(
      `SELECT * FROM ${table} WHERE ${where.join(' AND ')}
       ORDER BY ${orderBy} LIMIT ${add(limit)} OFFSET ${add(offset)}`,
      params
    );
    return { items: rows.map((row) => toJson(resource, row)) };
  });

  app.get(`${base}/:id`, async (request) => {
    const { id } = parse(idParams, request.params);
    const { rows } = await app.db.query(
      `SELECT * FROM ${table} WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
      [id, request.user.sub]
    );
    if (!rows[0]) throw new HttpError(404, 'NOT_FOUND', 'No encontrado');
    return toJson(resource, rows[0]);
  });

  app.post(base, async (request, reply) => {
    const data = parse(resource.schema, request.body) as Record<string, unknown>;
    await resource.validate?.(app.db, request.user.sub, data);
    const created = await upsert(app.db, resource, request.user.sub, randomUUID(), data);
    return reply.status(201).send(created);
  });

  // Upsert idempotente con id generado por el cliente (ideal para offline-first).
  app.put(`${base}/:id`, async (request) => {
    const { id } = parse(idParams, request.params);
    const data = parse(resource.schema, request.body) as Record<string, unknown>;
    await resource.validate?.(app.db, request.user.sub, data);
    return upsert(app.db, resource, request.user.sub, id, data);
  });

  app.patch(`${base}/:id`, async (request) => {
    const { id } = parse(idParams, request.params);
    const data = parse(resource.schema.partial(), request.body) as Record<string, unknown>;
    const entries = providedEntries(resource, data);
    if (entries.length === 0) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'No hay campos para actualizar');
    }
    await resource.validate?.(app.db, request.user.sub, data);

    const sets = entries.map(([column], index) => `${column} = $${index + 3}`);
    const { rows } = await app.db.query(
      `UPDATE ${table} SET ${sets.join(', ')}
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL RETURNING *`,
      [id, request.user.sub, ...entries.map(([, value]) => value)]
    );
    if (!rows[0]) throw new HttpError(404, 'NOT_FOUND', 'No encontrado');
    return toJson(resource, rows[0]);
  });

  app.delete(`${base}/:id`, async (request, reply) => {
    const { id } = parse(idParams, request.params);
    const userId = request.user.sub;
    await withTransaction(app.db, async (client) => {
      const { rowCount } = await client.query(
        `UPDATE ${table} SET deleted_at = now()
         WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
        [id, userId]
      );
      if (!rowCount) throw new HttpError(404, 'NOT_FOUND', 'No encontrado');
      await resource.afterDelete?.(client, userId, id);
    });
    return reply.status(204).send();
  });
}
