import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { registerResource, type Resource } from '../lib/crud.js';
import { HttpError, parse } from '../lib/errors.js';

const MAX_MONEY = 9_999_999_999.99;
const money = z.number().min(0).max(MAX_MONEY);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Usa un color como #FFB27A');
const isoDateTime = z.iso.datetime({ offset: true });

/** La categoría debe existir, estar activa y ser del usuario. */
async function ensureCategory(
  app: FastifyInstance,
  userId: string,
  categoryId: unknown
) {
  if (categoryId === undefined || categoryId === null) return;
  const { rowCount } = await app.db.query(
    'SELECT 1 FROM categories WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL',
    [categoryId, userId]
  );
  if (!rowCount) {
    throw new HttpError(400, 'INVALID_CATEGORY', 'La categoría no existe');
  }
}

export function registerResources(app: FastifyInstance) {
  const categories: Resource = {
    path: 'categories',
    table: 'categories',
    fields: [
      { key: 'name', column: 'name' },
      { key: 'monthlyLimit', column: 'monthly_limit' },
      { key: 'color', column: 'color' },
      { key: 'sortOrder', column: 'sort_order' },
    ],
    schema: z.object({
      name: z.string().trim().min(1).max(60),
      monthlyLimit: money.optional(),
      color: color.optional(),
      sortOrder: z.number().int().min(0).max(10_000).optional(),
    }),
    orderBy: 'sort_order ASC, created_at ASC',
    // Borrar una categoría borra sus gastos y suelta las apps vigiladas (igual que la app).
    afterDelete: async (client, userId, id) => {
      await client.query(
        `UPDATE expenses SET deleted_at = now()
         WHERE category_id = $1 AND user_id = $2 AND deleted_at IS NULL`,
        [id, userId]
      );
      await client.query(
        'UPDATE watched_apps SET category_id = NULL WHERE category_id = $1 AND user_id = $2',
        [id, userId]
      );
    },
  };

  const expenses: Resource = {
    path: 'expenses',
    table: 'expenses',
    fields: [
      { key: 'categoryId', column: 'category_id' },
      { key: 'amount', column: 'amount' },
      { key: 'reason', column: 'reason' },
      { key: 'source', column: 'source' },
      { key: 'appPackage', column: 'app_package' },
      { key: 'spentAt', column: 'spent_at' },
    ],
    schema: z.object({
      categoryId: z.uuid(),
      amount: z.number().positive().max(MAX_MONEY),
      reason: z.string().trim().max(200).optional(),
      source: z.enum(['manual', 'gate', 'emergency']).optional(),
      appPackage: z.string().max(255).nullable().optional(),
      spentAt: isoDateTime.optional(),
    }),
    orderBy: 'spent_at DESC, created_at DESC',
    validate: (_db, userId, data) => ensureCategory(app, userId, data.categoryId),
    listFilters: (query, add) => {
      const filters = parse(
        z.object({
          from: isoDateTime.optional(),
          to: isoDateTime.optional(),
          categoryId: z.uuid().optional(),
        }),
        query
      );
      const clauses: string[] = [];
      if (filters.from) clauses.push(`spent_at >= ${add(filters.from)}`);
      if (filters.to) clauses.push(`spent_at < ${add(filters.to)}`);
      if (filters.categoryId) clauses.push(`category_id = ${add(filters.categoryId)}`);
      return clauses;
    },
  };

  const goals: Resource = {
    path: 'savings-goals',
    table: 'savings_goals',
    fields: [
      { key: 'name', column: 'name' },
      { key: 'targetAmount', column: 'target_amount' },
      { key: 'savedAmount', column: 'saved_amount' },
      { key: 'color', column: 'color' },
      { key: 'icon', column: 'icon' },
      { key: 'targetDate', column: 'target_date' },
    ],
    schema: z.object({
      name: z.string().trim().min(1).max(80),
      targetAmount: money.optional(),
      savedAmount: money.optional(),
      color: color.optional(),
      icon: z.string().min(1).max(16).optional(),
      targetDate: z.iso.date().nullable().optional(),
    }),
    orderBy: 'created_at ASC',
  };

  const watchedApps: Resource = {
    path: 'watched-apps',
    table: 'watched_apps',
    fields: [
      { key: 'label', column: 'label' },
      { key: 'androidPackage', column: 'android_package' },
      { key: 'enabled', column: 'enabled' },
      { key: 'categoryId', column: 'category_id' },
      { key: 'kind', column: 'kind' },
    ],
    schema: z.object({
      label: z.string().trim().min(1).max(80),
      androidPackage: z
        .string()
        .max(255)
        .regex(/^[A-Za-z][\w]*(\.[A-Za-z][\w]*)+$/, 'Nombre de paquete inválido'),
      enabled: z.boolean().optional(),
      categoryId: z.uuid().nullable().optional(),
      kind: z.string().max(40).nullable().optional(),
    }),
    orderBy: 'label ASC',
    validate: (_db, userId, data) => ensureCategory(app, userId, data.categoryId),
  };

  for (const resource of [categories, expenses, goals, watchedApps]) {
    registerResource(app, resource);
  }
}
