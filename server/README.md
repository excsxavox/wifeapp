# WifeApp Core

API central de WifeApp: cuentas, presupuesto, gastos, metas, apps vigiladas y preferencias.
Node 24 + TypeScript + Fastify + PostgreSQL 17, todo en Docker.

## Arranque rápido (Docker)

```bash
cd server
cp .env.example .env        # y rellena POSTGRES_PASSWORD y JWT_SECRET
docker compose up -d --build
curl http://localhost:3000/health
npm install && npm run smoke   # prueba de humo opcional (24 comprobaciones)
```

Genera secretos seguros con `openssl rand -hex 32` (usa solo hex para `POSTGRES_PASSWORD`,
porque va dentro de una URL).

- **api**: `http://localhost:${API_PORT:-3000}`. Aplica las migraciones al arrancar.
- **db**: Postgres con volumen `pgdata`. No se publica al exterior; para conectarte desde tu
  máquina: `docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d` (solo 127.0.0.1).
- Parar: `docker compose down` (conserva datos). Borrar todo: `docker compose down -v`.

## Desarrollo sin Docker para la API

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d db
# en .env: DATABASE_URL=postgres://wifeapp:<password>@127.0.0.1:5432/wifeapp
npm install
npm run dev          # recarga en caliente
npm run migrate      # solo migraciones
npm run typecheck
```

## Variables de entorno

| Variable | Por defecto | Descripción |
| --- | --- | --- |
| `DATABASE_URL` | — | Conexión a Postgres (en compose se arma sola). |
| `JWT_SECRET` | — | **Obligatoria**, mínimo 32 caracteres. |
| `ACCESS_TOKEN_TTL` | `15m` | Vida del token de acceso. |
| `REFRESH_TOKEN_TTL_DAYS` | `30` | Vida del refresh token. |
| `PASSWORD_MIN_LENGTH` | `8` | Largo mínimo de contraseña (la app local usa 6). |
| `CORS_ORIGINS` | vacío | Orígenes web permitidos, separados por coma. |
| `TRUST_PROXY` | `false` | `true` si hay proxy/balanceador delante. |
| `RUN_MIGRATIONS` | `true` | Aplica migraciones al arrancar. |
| `GOOGLE_CLIENT_IDS` | vacío | IDs de cliente OAuth de Google aceptados (coma). Vacío = `/v1/auth/google` responde 503. |
| `RATE_LIMIT_MAX` | `200` | Solicitudes por minuto y por IP (login/registro: 10). |

## API (`/v1`, JSON)

Errores: `{ "error": { "code", "message", "details?" } }`. Las rutas salvo `/health`, `/ready`
y `/v1/auth/*` llevan `Authorization: Bearer <accessToken>`.

| Método y ruta | Qué hace |
| --- | --- |
| `POST /v1/auth/register` | Crea cuenta → `{ user, accessToken, refreshToken }` |
| `POST /v1/auth/login` | Inicia sesión |
| `POST /v1/auth/refresh` | Rota el refresh token (uso único; si se reutiliza se cierran todas las sesiones) |
| `POST /v1/auth/logout` | Revoca un refresh token |
| `POST /v1/auth/google` | `{ idToken }` de Google → verifica firma/audiencia/correo y crea o vincula la cuenta. Devuelve `needsUsername` si aún no eligió usuario |
| `GET /v1/auth/username-available?username=` | Público: `{ available, reason? }` (`invalid`, `reserved`, `taken`) |
| `PUT /v1/me/username` | Fija el nombre de usuario (3–20: letras, números, `.`, `_`; único sin distinguir mayúsculas) |
| `GET /v1/me` · `POST /v1/me/password` · `DELETE /v1/me` | Cuenta (borrar elimina todos sus datos; las cuentas solo de Google confirman con `idToken`) |
| `categories`, `expenses`, `savings-goals`, `watched-apps` | `GET` lista, `GET /:id`, `POST`, `PUT /:id` (upsert con id del cliente), `PATCH /:id`, `DELETE /:id` |
| `GET /v1/settings` · `PUT /v1/settings` | Preferencias (moneda, día de reinicio, compañero, avatar, rango KDA). `null` restablece. |
| `GET /v1/budget/status?from&to` | Gastado, restante y % por categoría (por defecto, el periodo en curso según `monthlyResetDay`) |
| `GET /health` · `GET /ready` | Liveness / conexión a la base de datos |

Filtros de `expenses`: `from`, `to`, `categoryId`. Listados: `limit` (≤ 1000), `offset`.

### Pensado para offline-first

- Los ids son UUID y se pueden generar en el cliente: `PUT /v1/<recurso>/:id` es idempotente.
- Borrado lógico: `GET /v1/<recurso>?since=<ISO>` devuelve todo lo creado, cambiado **o borrado**
  desde esa fecha (`deletedAt` ≠ null) ordenado por `updatedAt`. `since` es inclusivo; deduplica por `id`.
- Borrar una categoría borra sus gastos y suelta sus apps vigiladas, igual que la app.

## Seguridad

- Contraseñas con bcrypt (coste 12), máximo 72 bytes; el login iguala tiempos si el correo no existe.
- Refresh tokens guardados como hash SHA-256, con rotación y detección de reutilización.
- Cabeceras de seguridad (helmet), CORS cerrado por defecto, límite de solicitudes y contenedor sin root.
- El **código de emergencia no se sincroniza**: se queda en el dispositivo.
- Ante internet público: pon un proxy con HTTPS delante y activa `TRUST_PROXY=true`.

## Estructura

```
src/app.ts          plugins, errores y rutas
src/routes/         auth, resources (categorías/gastos/metas/apps), settings, budget
src/lib/crud.ts     CRUD genérico por usuario con borrado lógico
migrations/*.sql    esquema versionado (tabla schema_migrations)
scripts/smoke.mjs   prueba de punta a punta
```
