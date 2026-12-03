import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';

import type { Config } from './config.js';
import type { Db } from './db.js';
import { HttpError } from './lib/errors.js';
import { createGoogleVerifier, type GoogleVerifier } from './lib/google.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerBudgetRoutes } from './routes/budget.js';
import { registerResources } from './routes/resources.js';
import { registerSettingsRoutes } from './routes/settings.js';

declare module 'fastify' {
  interface FastifyInstance {
    config: Config;
    db: Db;
    authenticate: (request: FastifyRequest) => Promise<void>;
    verifyGoogleToken: GoogleVerifier;
  }
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string };
    user: { sub: string };
  }
}

const PG_MESSAGES: Record<string, string> = {
  categories_user_name_key: 'Ya existe una categoría con ese nombre',
  watched_apps_user_package_key: 'Esa app ya está vigilada',
};

export async function buildApp(
  config: Config,
  db: Db,
  deps: { verifyGoogleToken?: GoogleVerifier } = {}
): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      redact: ['req.headers.authorization', 'req.headers.cookie'],
    },
    trustProxy: config.TRUST_PROXY,
    bodyLimit: 1_048_576,
  });

  app.decorate('config', config);
  app.decorate('db', db);
  app.decorate(
    'verifyGoogleToken',
    deps.verifyGoogleToken ?? createGoogleVerifier(config.GOOGLE_CLIENT_IDS)
  );
  app.addHook('onClose', async () => {
    await db.end();
  });

  await app.register(helmet);
  await app.register(cors, { origin: config.CORS_ORIGINS.length > 0 ? config.CORS_ORIGINS : false });
  await app.register(rateLimit, { max: config.RATE_LIMIT_MAX, timeWindow: '1 minute' });
  await app.register(jwt, {
    secret: config.JWT_SECRET,
    sign: { expiresIn: config.ACCESS_TOKEN_TTL },
  });

  app.decorate('authenticate', async (request: FastifyRequest) => {
    try {
      await request.jwtVerify();
    } catch {
      throw new HttpError(401, 'UNAUTHORIZED', 'Sesión inválida o expirada');
    }
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) {
      return reply.status(error.status).send({
        error: { code: error.code, message: error.message, details: error.details },
      });
    }

    const pgError = error as unknown as { code?: string; constraint?: string };
    if (pgError.code === '23505') {
      return reply.status(409).send({
        error: {
          code: 'CONFLICT',
          message: PG_MESSAGES[pgError.constraint ?? ''] ?? 'Ya existe un registro igual',
        },
      });
    }
    if (pgError.code === '23503') {
      return reply
        .status(409)
        .send({ error: { code: 'REFERENCE_ERROR', message: 'Referencia inválida' } });
    }

    const status = (error as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) {
      request.log.error({ err: error }, 'Error no controlado');
      return reply
        .status(500)
        .send({ error: { code: 'INTERNAL', message: 'Error interno del servidor' } });
    }
    return reply.status(status).send({
      error: {
        code: status === 429 ? 'RATE_LIMITED' : 'BAD_REQUEST',
        message:
          status === 429
            ? 'Demasiadas solicitudes, espera un momento'
            : error instanceof Error
              ? error.message
              : 'Solicitud inválida',
      },
    });
  });

  app.setNotFoundHandler((_request, reply) => {
    reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Ruta no encontrada' } });
  });

  // Sin sesión.
  app.get('/health', async () => ({ status: 'ok' }));
  app.get('/ready', async (_request, reply) => {
    try {
      await db.query('SELECT 1');
      return { status: 'ready' };
    } catch {
      return reply.status(503).send({ status: 'unavailable' });
    }
  });
  registerAuthRoutes(app);

  // Con sesión.
  await app.register(async (secured) => {
    secured.addHook('onRequest', secured.authenticate);
    registerResources(secured);
    registerSettingsRoutes(secured);
    registerBudgetRoutes(secured);
  });

  return app;
}
