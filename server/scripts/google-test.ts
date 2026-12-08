// Prueba en proceso del acceso con Google y del nombre de usuario (sin llamar a Google:
// se inyecta un verificador falso). Requiere DATABASE_URL y JWT_SECRET.
//   npx tsx --env-file=.env scripts/google-test.ts
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { HttpError } from '../src/lib/errors.js';
import { runMigrations } from '../src/migrate.js';

const config = loadConfig({ ...process.env, RATE_LIMIT_MAX: '10000', LOG_LEVEL: 'silent' });
const db = createPool(config.DATABASE_URL);
await runMigrations(db);

const run = randomUUID().slice(0, 8);
const identities = new Map<string, { sub: string; email: string; name: string | null }>();
const app = await buildApp(config, db, {
  verifyGoogleToken: async (token) => {
    const identity = identities.get(token);
    if (!identity) throw new HttpError(401, 'INVALID_GOOGLE_TOKEN', 'token inválido');
    return identity;
  },
});

async function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object, token?: string) {
  const res = await app.inject({
    method,
    url,
    payload,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null };
}

let passed = 0;
async function step(name: string, fn: () => Promise<void>) {
  await fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

const idToken = `fake-token-${run}-aaaaaaaaaaaaaaaaaaaa`;
const other = `fake-token-${run}-bbbbbbbbbbbbbbbbbbbb`;
identities.set(idToken, { sub: `sub-${run}-1`, email: `g1-${run}@example.com`, name: 'Ana' });
identities.set(other, { sub: `sub-${run}-2`, email: `g2-${run}@example.com`, name: 'Beto' });
const wanted = `ana_${run}`;
let access = '';
let accessOther = '';

try {
  await step('token inválido -> 401', async () => {
    const res = await call('POST', '/v1/auth/google', { idToken: 'x'.repeat(30) });
    assert.equal(res.status, 401);
  });

  await step('primer acceso con Google crea cuenta sin usuario', async () => {
    const res = await call('POST', '/v1/auth/google', { idToken });
    assert.equal(res.status, 200);
    assert.equal(res.json.needsUsername, true);
    assert.equal(res.json.user.username, null);
    access = res.json.accessToken;
  });

  await step('nombre libre / inválido / reservado', async () => {
    assert.deepEqual((await call('GET', `/v1/auth/username-available?username=${wanted}`)).json, {
      available: true,
    });
    assert.equal(
      (await call('GET', '/v1/auth/username-available?username=a b')).json.reason,
      'invalid'
    );
    assert.equal(
      (await call('GET', '/v1/auth/username-available?username=Admin')).json.reason,
      'reserved'
    );
  });

  await step('guardar nombre de usuario', async () => {
    const res = await call('PUT', '/v1/me/username', { username: wanted }, access);
    assert.equal(res.status, 200);
    assert.equal(res.json.username, wanted);
    const me = await call('GET', '/v1/me', undefined, access);
    assert.equal(me.json.username, wanted);
    assert.equal(me.json.hasPassword, false);
  });

  await step('nombre ocupado (sin distinguir mayúsculas)', async () => {
    const check = await call('GET', `/v1/auth/username-available?username=${wanted.toUpperCase()}`);
    assert.deepEqual(check.json, { available: false, reason: 'taken' });
    const second = await call('POST', '/v1/auth/google', { idToken: other });
    accessOther = second.json.accessToken;
    const res = await call('PUT', '/v1/me/username', { username: wanted.toUpperCase() }, accessOther);
    assert.equal(res.status, 409);
    assert.equal(res.json.error.code, 'USERNAME_TAKEN');
  });

  await step('mi propio nombre no cuenta como ocupado al re-guardarlo', async () => {
    const res = await call('PUT', '/v1/me/username', { username: wanted.toUpperCase() }, access);
    assert.equal(res.status, 200);
  });

  await step('segundo acceso reutiliza la cuenta', async () => {
    const res = await call('POST', '/v1/auth/google', { idToken });
    assert.equal(res.json.needsUsername, false);
    assert.equal(res.json.user.username, wanted.toUpperCase());
  });

  await step('cuenta solo de Google no entra con contraseña', async () => {
    const res = await call('POST', '/v1/auth/login', {
      email: `g1-${run}@example.com`,
      password: 'wifeapp-dummy-password',
    });
    assert.equal(res.status, 401);
    const pass = await call(
      'POST',
      '/v1/me/password',
      { currentPassword: 'x', newPassword: 'nueva-clave-123' },
      access
    );
    assert.equal(pass.json.error.code, 'NO_PASSWORD');
  });

  await step('google vincula una cuenta con contraseña del mismo correo', async () => {
    const email = `v-${run}@example.com`;
      const reg = await call('POST', '/v1/auth/register', {
        username: `v_${run}`,
        email,
        password: 'clave-segura-123',
      });
    identities.set(`fake-token-${run}-cccccccccccccccccccc`, {
      sub: `sub-${run}-3`,
      email,
      name: null,
    });
    const res = await call('POST', '/v1/auth/google', {
      idToken: `fake-token-${run}-cccccccccccccccccccc`,
    });
    assert.equal(res.json.user.id, reg.json.user.id);
    assert.equal(res.json.needsUsername, true);
  });

  await step('borrar cuenta de Google con idToken (no con token ajeno)', async () => {
    const bad = await call('DELETE', '/v1/me', { idToken: other }, access);
    assert.equal(bad.status, 401);
    const ok = await call('DELETE', '/v1/me', { idToken }, access);
    assert.equal(ok.status, 204);
    const check = await call('GET', `/v1/auth/username-available?username=${wanted}`);
    assert.equal(check.json.available, true);
    await call('DELETE', '/v1/me', { idToken: other }, accessOther);
  });

  console.log(`\n${passed} comprobaciones correctas`);
} finally {
  await app.close();
}
