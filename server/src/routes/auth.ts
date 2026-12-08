import { createHash, randomBytes } from 'node:crypto';

import bcrypt from 'bcryptjs';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { z } from 'zod';

import { withTransaction } from '../db.js';
import { HttpError, parse } from '../lib/errors.js';

type Queryable = pg.Pool | pg.PoolClient;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const normalizeEmail = (email: string) => email.trim().toLowerCase();

const USERNAME_PATTERN = /^[A-Za-z0-9_.]{3,20}$/;
const RESERVED_USERNAMES = new Set([
  'admin',
  'administrador',
  'root',
  'wifeapp',
  'soporte',
  'support',
  'ayuda',
  'help',
  'null',
  'undefined',
]);

/** bcrypt solo usa los primeros 72 bytes: rechazamos lo que se truncaría. */
const MAX_PASSWORD_BYTES = 72;

export function registerAuthRoutes(app: FastifyInstance) {
  const { config } = app;

  const password = z
    .string()
    .min(config.PASSWORD_MIN_LENGTH, `Mínimo ${config.PASSWORD_MIN_LENGTH} caracteres`)
    .refine((value) => Buffer.byteLength(value, 'utf8') <= MAX_PASSWORD_BYTES, {
      message: `Máximo ${MAX_PASSWORD_BYTES} bytes`,
    });
  const email = z.email().max(254).transform(normalizeEmail);
  const username = z
    .string()
    .trim()
    .regex(USERNAME_PATTERN, 'Usa de 3 a 20 caracteres: letras, números, punto o guion bajo');

  type UserRow = { id: string; email: string | null; username: string | null };
  const publicUser = (user: UserRow) => ({
    id: user.id,
    email: user.email,
    username: user.username,
  });

  async function usernameStatus(db: Queryable, value: string, exceptUserId?: string) {
    if (RESERVED_USERNAMES.has(value.toLowerCase())) {
      return { available: false, reason: 'reserved' as const };
    }
    const { rows } = await db.query<{ id: string }>(
      'SELECT id FROM users WHERE lower(username) = lower($1) AND ($2::uuid IS NULL OR id <> $2)',
      [value, exceptUserId ?? null]
    );
    return rows.length > 0
      ? { available: false, reason: 'taken' as const }
      : { available: true as const };
  }

  // Hash falso para igualar el tiempo de respuesta cuando el correo no existe.
  const dummyHash = bcrypt.hashSync('wifeapp-dummy-password', config.BCRYPT_COST);

  async function issueTokens(db: Queryable, userId: string) {
    const accessToken = app.jwt.sign({ sub: userId });
    const decoded = app.jwt.decode<{ exp: number; iat: number }>(accessToken);
    const refreshToken = randomBytes(32).toString('base64url');
    await db.query(
      `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, now() + make_interval(days => $3::int))`,
      [userId, sha256(refreshToken), config.REFRESH_TOKEN_TTL_DAYS]
    );
    return {
      tokenType: 'Bearer' as const,
      accessToken,
      expiresIn: decoded && decoded.exp && decoded.iat ? decoded.exp - decoded.iat : undefined,
      refreshToken,
    };
  }

  const strictLimit = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };

  // Registro WifeApp: nombre de usuario + contraseña (correo opcional).
  app.post('/v1/auth/register', strictLimit, async (request, reply) => {
    const body = parse(
      z.object({
        username,
        password,
        email: email.optional(),
      }),
      request.body
    );
    const status = await usernameStatus(app.db, body.username);
    if (!status.available) {
      throw new HttpError(
        409,
        status.reason === 'reserved' ? 'USERNAME_RESERVED' : 'USERNAME_TAKEN',
        status.reason === 'reserved'
          ? 'Ese nombre de usuario no está permitido'
          : 'Ese nombre de usuario ya está en uso'
      );
    }
    const hash = await bcrypt.hash(body.password, config.BCRYPT_COST);

    let user: UserRow;
    try {
      const { rows } = await app.db.query<UserRow>(
        `INSERT INTO users (email, username, password_hash)
         VALUES ($1, $2, $3)
         RETURNING id, email, username`,
        [body.email ?? null, body.username, hash]
      );
      user = rows[0]!;
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        const detail = String((error as { detail?: string }).detail ?? '');
        if (detail.toLowerCase().includes('username')) {
          throw new HttpError(409, 'USERNAME_TAKEN', 'Ese nombre de usuario ya está en uso');
        }
        throw new HttpError(409, 'EMAIL_TAKEN', 'Ese correo ya tiene una cuenta');
      }
      throw error;
    }
    return reply
      .status(201)
      .send({ user: publicUser(user), ...(await issueTokens(app.db, user.id)) });
  });

  // ¿Está libre este nombre de usuario? Público para poder consultarlo al escribir.
  app.get(
    '/v1/auth/username-available',
    { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (request) => {
      const query = parse(z.object({ username: z.string().max(64) }), request.query);
      const value = query.username.trim();
      if (!USERNAME_PATTERN.test(value)) return { available: false, reason: 'invalid' };
      return usernameStatus(app.db, value);
    }
  );

  // Acceso con Google: el servidor verifica el idToken y crea o recupera la cuenta.
  // Si la cuenta aún no tiene nombre de usuario, `needsUsername` es true.
  app.post('/v1/auth/google', strictLimit, async (request) => {
    const { idToken } = parse(
      z.object({ idToken: z.string().min(20).max(4096) }),
      request.body
    );
    const identity = await app.verifyGoogleToken(idToken);

    let user: UserRow;
    try {
      user = await withTransaction(app.db, async (client) => {
        const found = await client.query<UserRow>(
          'SELECT id, email, username FROM users WHERE google_sub = $1',
          [identity.sub]
        );
        if (found.rows[0]) return found.rows[0];

        // Correo ya registrado con contraseña: Google lo verificó, así que se vincula.
        const linked = await client.query<UserRow>(
          `UPDATE users SET google_sub = $1
           WHERE lower(email) = $2 AND google_sub IS NULL
           RETURNING id, email, username`,
          [identity.sub, identity.email]
        );
        if (linked.rows[0]) return linked.rows[0];

        const created = await client.query<UserRow>(
          'INSERT INTO users (email, google_sub) VALUES ($1, $2) RETURNING id, email, username',
          [identity.email, identity.sub]
        );
        return created.rows[0]!;
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new HttpError(409, 'EMAIL_TAKEN', 'Ese correo ya está vinculado a otra cuenta de Google');
      }
      throw error;
    }

    return {
      user: publicUser(user),
      needsUsername: user.username === null,
      ...(await issueTokens(app.db, user.id)),
    };
  });

  // Login con nombre de usuario o correo (`login` o `email` por compatibilidad).
  app.post('/v1/auth/login', strictLimit, async (request) => {
    const body = parse(
      z
        .object({
          login: z.string().min(1).max(254).optional(),
          email: z.string().min(1).max(254).optional(),
          password: z.string().min(1).max(256),
        })
        .refine((value) => Boolean(value.login?.trim() || value.email?.trim()), {
          message: 'Escribe tu nombre de usuario o correo',
        }),
      request.body
    );
    const identifier = (body.login ?? body.email)!.trim().toLowerCase();
    const { rows } = await app.db.query<UserRow & { password_hash: string | null }>(
      `SELECT id, email, username, password_hash FROM users
       WHERE lower(email) = $1 OR lower(username) = $1`,
      [identifier]
    );
    const user = rows[0];
    const ok = await bcrypt.compare(body.password, user?.password_hash ?? dummyHash);
    // Las cuentas solo de Google no tienen contraseña: nunca entran por aquí.
    if (!user || !user.password_hash || !ok) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Usuario o contraseña incorrectos');
    }
    return { user: publicUser(user), ...(await issueTokens(app.db, user.id)) };
  });

  // Rotación: cada refresh token sirve una sola vez. Si se reutiliza uno ya usado
  // asumimos robo y cerramos todas las sesiones de esa cuenta.
  app.post('/v1/auth/refresh', strictLimit, async (request) => {
    const { refreshToken } = parse(
      z.object({ refreshToken: z.string().min(1).max(256) }),
      request.body
    );
    const outcome = await withTransaction(app.db, async (client) => {
      const { rows } = await client.query<{
        id: string;
        user_id: string;
        revoked_at: Date | null;
        expired: boolean;
      }>(
        `SELECT id, user_id, revoked_at, expires_at <= now() AS expired
         FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE`,
        [sha256(refreshToken)]
      );
      const row = rows[0];
      if (!row) return { kind: 'invalid' as const };
      if (row.revoked_at) {
        await client.query(
          'UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
          [row.user_id]
        );
        return { kind: 'reused' as const };
      }
      if (row.expired) return { kind: 'invalid' as const };
      await client.query('UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1', [row.id]);
      return { kind: 'ok' as const, tokens: await issueTokens(client, row.user_id) };
    });
    if (outcome.kind !== 'ok') {
      throw new HttpError(401, 'INVALID_REFRESH_TOKEN', 'Sesión inválida o expirada');
    }
    return outcome.tokens;
  });

  app.post('/v1/auth/logout', async (request, reply) => {
    const { refreshToken } = parse(
      z.object({ refreshToken: z.string().min(1).max(256) }),
      request.body
    );
    await app.db.query(
      'UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL',
      [sha256(refreshToken)]
    );
    return reply.status(204).send();
  });

  // ---- Cuenta (requiere sesión) ----
  app.register(async (secured) => {
    secured.addHook('onRequest', secured.authenticate);

    secured.get('/v1/me', async (request) => {
      const { rows } = await app.db.query<
        UserRow & { created_at: Date; has_password: boolean }
      >(
        `SELECT id, email, username, created_at, password_hash IS NOT NULL AS has_password
         FROM users WHERE id = $1`,
        [request.user.sub]
      );
      const user = rows[0];
      if (!user) throw new HttpError(401, 'UNAUTHORIZED', 'Sesión inválida o expirada');
      return {
        ...publicUser(user),
        hasPassword: user.has_password,
        createdAt: user.created_at,
      };
    });

    // Define o cambia el nombre de usuario (único, sin distinguir mayúsculas).
    secured.put('/v1/me/username', strictLimit, async (request) => {
      const body = parse(z.object({ username }), request.body);
      const status = await usernameStatus(app.db, body.username, request.user.sub);
      if (!status.available) {
        throw new HttpError(
          409,
          status.reason === 'reserved' ? 'USERNAME_RESERVED' : 'USERNAME_TAKEN',
          status.reason === 'reserved'
            ? 'Ese nombre de usuario no está permitido'
            : 'Ese nombre de usuario ya está en uso'
        );
      }
      try {
        const { rows } = await app.db.query<UserRow>(
          'UPDATE users SET username = $2 WHERE id = $1 RETURNING id, email, username',
          [request.user.sub, body.username]
        );
        if (!rows[0]) throw new HttpError(401, 'UNAUTHORIZED', 'Sesión inválida o expirada');
        return publicUser(rows[0]);
      } catch (error) {
        // Otra persona lo tomó entre la comprobación y el guardado.
        if ((error as { code?: string }).code === '23505') {
          throw new HttpError(409, 'USERNAME_TAKEN', 'Ese nombre de usuario ya está en uso');
        }
        throw error;
      }
    });

    secured.post('/v1/me/password', strictLimit, async (request, reply) => {
      const body = parse(
        z.object({ currentPassword: z.string().min(1).max(256), newPassword: password }),
        request.body
      );
      const { rows } = await app.db.query<{ password_hash: string | null }>(
        'SELECT password_hash FROM users WHERE id = $1',
        [request.user.sub]
      );
      const current = rows[0];
      if (current && !current.password_hash) {
        throw new HttpError(409, 'NO_PASSWORD', 'Esta cuenta entra con Google y no tiene contraseña');
      }
      if (
        !current?.password_hash ||
        !(await bcrypt.compare(body.currentPassword, current.password_hash))
      ) {
        throw new HttpError(401, 'INVALID_CREDENTIALS', 'La contraseña actual no es correcta');
      }
      const hash = await bcrypt.hash(body.newPassword, config.BCRYPT_COST);
      await withTransaction(app.db, async (client) => {
        await client.query('UPDATE users SET password_hash = $2 WHERE id = $1', [
          request.user.sub,
          hash,
        ]);
        await client.query(
          'UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
          [request.user.sub]
        );
      });
      return reply.status(204).send();
    });

    // Borra la cuenta y todos sus datos (ON DELETE CASCADE).
    secured.delete('/v1/me', strictLimit, async (request, reply) => {
      // Con contraseña: `password`. Cuenta solo de Google: un `idToken` recién emitido.
      const body = parse(
        z.object({
          password: z.string().min(1).max(256).optional(),
          idToken: z.string().min(20).max(4096).optional(),
        }),
        request.body
      );
      const { rows } = await app.db.query<{ password_hash: string | null; google_sub: string | null }>(
        'SELECT password_hash, google_sub FROM users WHERE id = $1',
        [request.user.sub]
      );
      const current = rows[0];
      if (!current) throw new HttpError(401, 'UNAUTHORIZED', 'Sesión inválida o expirada');

      let confirmed = false;
      if (current.password_hash && body.password) {
        confirmed = await bcrypt.compare(body.password, current.password_hash);
      } else if (!current.password_hash && current.google_sub && body.idToken) {
        const identity = await app.verifyGoogleToken(body.idToken);
        confirmed = identity.sub === current.google_sub;
      }
      if (!confirmed) {
        throw new HttpError(401, 'INVALID_CREDENTIALS', 'No se pudo confirmar tu identidad');
      }
      await app.db.query('DELETE FROM users WHERE id = $1', [request.user.sub]);
      return reply.status(204).send();
    });
  });
}
