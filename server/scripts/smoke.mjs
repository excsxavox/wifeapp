// Prueba de humo de punta a punta contra una API en marcha.
//   node scripts/smoke.mjs            (usa http://127.0.0.1:3000)
//   BASE_URL=http://host:3000 node scripts/smoke.mjs
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:3000';

async function call(method, path, { body, token } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

let passed = 0;
async function step(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n      ${error.message}`);
    process.exitCode = 1;
    throw error;
  }
}

const run = randomUUID().slice(0, 8);
const username = `smoke_${run.slice(0, 8)}`;
const email = `smoke-${run}@example.com`;
const password = 'clave-segura-123';
let tokens;
let categoryId;
let expenseId;

await step('GET /health', async () => {
  const res = await call('GET', '/health');
  assert.equal(res.status, 200);
  assert.equal(res.json.status, 'ok');
});

await step('GET /ready (base de datos)', async () => {
  const res = await call('GET', '/ready');
  assert.equal(res.status, 200);
});

await step('registro valida contraseña corta', async () => {
  const res = await call('POST', '/v1/auth/register', {
    body: { username, email, password: '123' },
  });
  assert.equal(res.status, 400);
  assert.equal(res.json.error.code, 'VALIDATION_ERROR');
});

await step('registro crea cuenta y devuelve tokens', async () => {
  const res = await call('POST', '/v1/auth/register', {
    body: { username, email, password },
  });
  assert.equal(res.status, 201);
  assert.equal(res.json.user.email, email);
  assert.equal(res.json.user.username, username);
  assert.ok(res.json.accessToken && res.json.refreshToken);
  tokens = res.json;
});

await step('registro repetido -> 409', async () => {
  const res = await call('POST', '/v1/auth/register', {
    body: { username: username.toUpperCase(), email: `otro-${run}@example.com`, password },
  });
  assert.equal(res.status, 409);
  assert.equal(res.json.error.code, 'USERNAME_TAKEN');
});

await step('login con clave incorrecta -> 401', async () => {
  const res = await call('POST', '/v1/auth/login', {
    body: { login: username, password: 'otra-clave-123' },
  });
  assert.equal(res.status, 401);
});

await step('login correcto por usuario y por correo', async () => {
  const byUser = await call('POST', '/v1/auth/login', { body: { login: username, password } });
  assert.equal(byUser.status, 200);
  const byEmail = await call('POST', '/v1/auth/login', { body: { email, password } });
  assert.equal(byEmail.status, 200);
  tokens = byEmail;
});

await step('rutas protegidas exigen token', async () => {
  assert.equal((await call('GET', '/v1/categories')).status, 401);
  assert.equal((await call('GET', '/v1/categories', { token: 'basura' })).status, 401);
});

await step('GET /v1/me', async () => {
  const res = await call('GET', '/v1/me', { token: tokens.accessToken });
  assert.equal(res.status, 200);
  assert.equal(res.json.email, email);
});

await step('crear categoría', async () => {
  const res = await call('POST', '/v1/categories', {
    token: tokens.accessToken,
    body: { name: 'Comida', monthlyLimit: 450, color: '#FFB27A' },
  });
  assert.equal(res.status, 201);
  assert.equal(res.json.monthlyLimit, 450);
  categoryId = res.json.id;
});

await step('categoría duplicada (sin importar mayúsculas) -> 409', async () => {
  const res = await call('POST', '/v1/categories', {
    token: tokens.accessToken,
    body: { name: 'comida', monthlyLimit: 10 },
  });
  assert.equal(res.status, 409);
});

await step('color inválido -> 400', async () => {
  const res = await call('POST', '/v1/categories', {
    token: tokens.accessToken,
    body: { name: 'X', color: 'rojo' },
  });
  assert.equal(res.status, 400);
});

await step('PATCH categoría', async () => {
  const res = await call('PATCH', `/v1/categories/${categoryId}`, {
    token: tokens.accessToken,
    body: { monthlyLimit: 500 },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json.monthlyLimit, 500);
  assert.equal(res.json.name, 'Comida');
});

await step('PUT con id del cliente es idempotente', async () => {
  const id = randomUUID();
  const body = { name: 'Banca', monthlyLimit: 200 };
  const first = await call('PUT', `/v1/categories/${id}`, { token: tokens.accessToken, body });
  const second = await call('PUT', `/v1/categories/${id}`, { token: tokens.accessToken, body });
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(first.json.id, id);
  const list = await call('GET', '/v1/categories', { token: tokens.accessToken });
  assert.equal(list.json.items.filter((c) => c.name === 'Banca').length, 1);
});

await step('crear gasto', async () => {
  const res = await call('POST', '/v1/expenses', {
    token: tokens.accessToken,
    body: { categoryId, amount: 12.5, reason: 'Almuerzo', source: 'manual' },
  });
  assert.equal(res.status, 201);
  assert.equal(res.json.amount, 12.5);
  expenseId = res.json.id;
});

await step('gasto con categoría ajena/inexistente -> 400', async () => {
  const res = await call('POST', '/v1/expenses', {
    token: tokens.accessToken,
    body: { categoryId: randomUUID(), amount: 5 },
  });
  assert.equal(res.status, 400);
  assert.equal(res.json.error.code, 'INVALID_CATEGORY');
});

await step('gasto con monto negativo -> 400', async () => {
  const res = await call('POST', '/v1/expenses', {
    token: tokens.accessToken,
    body: { categoryId, amount: -3 },
  });
  assert.equal(res.status, 400);
});

await step('estado del presupuesto suma lo gastado', async () => {
  const res = await call('GET', '/v1/budget/status', { token: tokens.accessToken });
  assert.equal(res.status, 200);
  const food = res.json.categories.find((c) => c.id === categoryId);
  assert.equal(food.spent, 12.5);
  assert.equal(food.remaining, 487.5);
  assert.equal(food.overBudget, false);
  assert.equal(res.json.totalSpent, 12.5);
});

await step('ajustes: valores por defecto y actualización', async () => {
  const before = await call('GET', '/v1/settings', { token: tokens.accessToken });
  assert.equal(before.json.currency, 'USD');
  assert.equal(before.json.companionRole, 'esposa');
  const res = await call('PUT', '/v1/settings', {
    token: tokens.accessToken,
    body: { currency: 'EUR', monthlyResetDay: 5 },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json.currency, 'EUR');
  assert.equal(res.json.monthlyResetDay, 5);
  const bad = await call('PUT', '/v1/settings', {
    token: tokens.accessToken,
    body: { emergencyPin: '1234' },
  });
  assert.equal(bad.status, 400);
});

await step('aislamiento: otro usuario no ve ni toca mis datos', async () => {
  const other = await call('POST', '/v1/auth/register', {
    body: { username: `otro_${run.slice(0, 8)}`, email: `otro-${run}@example.com`, password },
  });
  const t = other.json.accessToken;
  const list = await call('GET', '/v1/categories', { token: t });
  assert.equal(list.json.items.length, 0);
  assert.equal((await call('GET', `/v1/categories/${categoryId}`, { token: t })).status, 404);
  assert.equal((await call('DELETE', `/v1/expenses/${expenseId}`, { token: t })).status, 404);
  const steal = await call('PUT', `/v1/categories/${categoryId}`, {
    token: t,
    body: { name: 'Mía ahora' },
  });
  assert.equal(steal.status, 409);
});

await step('borrar categoría borra sus gastos (sincronización ve tombstones)', async () => {
  const since = new Date(Date.now() - 60_000).toISOString();
  assert.equal((await call('DELETE', `/v1/categories/${categoryId}`, { token: tokens.accessToken })).status, 204);
  const active = await call('GET', '/v1/expenses', { token: tokens.accessToken });
  assert.equal(active.json.items.length, 0);
  const sync = await call('GET', `/v1/expenses?since=${encodeURIComponent(since)}`, {
    token: tokens.accessToken,
  });
  assert.equal(sync.json.items.length, 1);
  assert.ok(sync.json.items[0].deletedAt);
});

await step('refresh rota el token y detecta reutilización', async () => {
  const first = await call('POST', '/v1/auth/refresh', { body: { refreshToken: tokens.refreshToken } });
  assert.equal(first.status, 200);
  assert.notEqual(first.json.refreshToken, tokens.refreshToken);
  const reuse = await call('POST', '/v1/auth/refresh', { body: { refreshToken: tokens.refreshToken } });
  assert.equal(reuse.status, 401);
  // La reutilización revoca también la sesión nueva.
  const after = await call('POST', '/v1/auth/refresh', { body: { refreshToken: first.json.refreshToken } });
  assert.equal(after.status, 401);
});

await step('cambiar contraseña y eliminar cuenta', async () => {
  const login = await call('POST', '/v1/auth/login', { body: { email, password } });
  const token = login.json.accessToken;
  const wrong = await call('POST', '/v1/me/password', {
    token,
    body: { currentPassword: 'incorrecta-123', newPassword: 'nueva-clave-456' },
  });
  assert.equal(wrong.status, 401);
  const ok = await call('POST', '/v1/me/password', {
    token,
    body: { currentPassword: password, newPassword: 'nueva-clave-456' },
  });
  assert.equal(ok.status, 204);
  assert.equal((await call('POST', '/v1/auth/login', { body: { email, password } })).status, 401);
  const relog = await call('POST', '/v1/auth/login', { body: { email, password: 'nueva-clave-456' } });
  assert.equal(relog.status, 200);
  const del = await call('DELETE', '/v1/me', { token: relog.json.accessToken, body: { password: 'nueva-clave-456' } });
  assert.equal(del.status, 204);
  assert.equal((await call('POST', '/v1/auth/login', { body: { email, password: 'nueva-clave-456' } })).status, 401);
});

await step('ruta inexistente -> 404 JSON', async () => {
  const res = await call('GET', '/nada');
  assert.equal(res.status, 404);
  assert.equal(res.json.error.code, 'NOT_FOUND');
});

console.log(`\n${passed} comprobaciones correctas`);
