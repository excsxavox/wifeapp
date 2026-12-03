import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { HttpError, parse } from '../lib/errors.js';

/** Periodo mensual que empieza el día `resetDay` (UTC). `to` es exclusivo. */
export function currentPeriod(now: Date, resetDay: number) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const startMonth = now.getUTCDate() >= resetDay ? month : month - 1;
  return {
    from: new Date(Date.UTC(year, startMonth, resetDay)),
    to: new Date(Date.UTC(year, startMonth + 1, resetDay)),
  };
}

const roundMoney = (value: number) => Math.round(value * 100) / 100;

const query = z.object({
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
});

export function registerBudgetRoutes(app: FastifyInstance) {
  // Gastado / restante por categoría en un periodo (por defecto, el mes en curso).
  app.get('/v1/budget/status', async (request) => {
    const userId = request.user.sub;
    const { from, to } = parse(query, request.query);

    let start: Date;
    let end: Date;
    if (from && to) {
      start = new Date(from);
      end = new Date(to);
    } else {
      const { rows } = await app.db.query<{ value: string }>(
        `SELECT value FROM user_settings WHERE user_id = $1 AND key = 'monthlyResetDay'`,
        [userId]
      );
      const period = currentPeriod(new Date(), Number(rows[0]?.value ?? 1));
      start = from ? new Date(from) : period.from;
      end = to ? new Date(to) : period.to;
    }
    if (start >= end) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'from debe ser anterior a to');
    }

    const { rows } = await app.db.query<{
      id: string;
      name: string;
      monthly_limit: number;
      color: string;
      sort_order: number;
      spent: number;
    }>(
      `SELECT c.id, c.name, c.monthly_limit, c.color, c.sort_order,
              COALESCE(SUM(e.amount), 0) AS spent
       FROM categories c
       LEFT JOIN expenses e
         ON e.category_id = c.id AND e.user_id = c.user_id
        AND e.deleted_at IS NULL AND e.spent_at >= $2 AND e.spent_at < $3
       WHERE c.user_id = $1 AND c.deleted_at IS NULL
       GROUP BY c.id
       ORDER BY c.sort_order ASC, c.created_at ASC`,
      [userId, start, end]
    );

    const categories = rows.map((row) => {
      const spent = roundMoney(row.spent);
      const limit = row.monthly_limit;
      return {
        id: row.id,
        name: row.name,
        color: row.color,
        sortOrder: row.sort_order,
        monthlyLimit: limit,
        spent,
        remaining: roundMoney(limit - spent),
        percent: limit > 0 ? Math.round((spent / limit) * 1000) / 10 : spent > 0 ? 100 : 0,
        overBudget: spent > limit,
      };
    });

    return {
      period: { from: start.toISOString(), to: end.toISOString() },
      totalBudget: roundMoney(categories.reduce((sum, c) => sum + c.monthlyLimit, 0)),
      totalSpent: roundMoney(categories.reduce((sum, c) => sum + c.spent, 0)),
      categories,
    };
  });
}
