# WifeApp Core — servidor

API de WifeApp: cuentas (usuario, correo y Google), tokens y rutas de presupuesto.

La app **no habla con Postgres**. Solo llama a esta API por HTTPS.

| | |
|---|---|
| **Producción** | `https://wiffe.innovamf.com` |
| **Salud** | `GET /health` → `{"status":"ok"}` |
| **Listo** | `GET /ready` → `{"status":"ready"}` (API + base de datos) |
| **Stack** | Node 24 · Fastify · PostgreSQL 17 · Docker |

La app de producción ya apunta a ese dominio (`eas.json` y `.env.example` → `EXPO_PUBLIC_API_URL`).

---

## Qué debe tener el servidor

En el VPS (o máquina) donde corre el back:

1. **Docker** y **Docker Compose**.
2. El código de esta carpeta `server/` (o el repo del back).
3. Un archivo **`.env`** (nunca lo subas a git) con secretos.
4. Puertos **80/443** abiertos y un proxy con HTTPS delante (Nginx, Caddy, etc.).
5. Dominio `wiffe.innovamf.com` apuntando a esa máquina.

Postgres **no** se publica a internet. Solo la API escucha en el puerto 3000 (o el de `API_PORT`).

### Variables obligatorias (`.env`)

Copia el ejemplo y rellénalo:

```bash
cp .env.example .env
```

| Variable | Obligatoria | Qué poner |
|---|---|---|
| `POSTGRES_PASSWORD` | Sí | Contraseña de la base. Solo hex: `openssl rand -hex 32` |
| `JWT_SECRET` | Sí | Mínimo 32 caracteres: `openssl rand -hex 32` |
| `POSTGRES_DB` | No | `wifeapp` |
| `POSTGRES_USER` | No | `wifeapp` |
| `API_PORT` | No | `3000` |
| `TRUST_PROXY` | En producción | `true` si hay Nginx/Caddy delante |
| `GOOGLE_CLIENT_IDS` | Si usas Google | El mismo ID **Web** que `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` en la app |
| `CORS_ORIGINS` | Solo web | Orígenes separados por coma. El APK nativo no lo necesita |
| `PASSWORD_MIN_LENGTH` | No | `8` (la app exige el mismo mínimo) |

`DATABASE_URL` la arma Docker Compose sola (`db` como host). No hace falta ponerla en producción con Compose.

---

## Subir / actualizar el servidor desplegado

En el VPS, dentro de la carpeta del back:

```bash
git pull
# Si es la primera vez:
#   cp .env.example .env
#   nano .env   # POSTGRES_PASSWORD, JWT_SECRET, TRUST_PROXY=true, GOOGLE_CLIENT_IDS

docker compose up -d --build
```

Comprueba que quedó vivo:

```bash
curl -sS https://wiffe.innovamf.com/health
curl -sS https://wiffe.innovamf.com/ready
```

Tienen que responder `ok` y `ready`. Si `/ready` falla, la API no llega a Postgres.

Parar sin borrar datos: `docker compose down`  
Borrar base y volumen: `docker compose down -v` (irreversible)

Las migraciones (`migrations/*.sql`) se aplican solas al arrancar la API (`RUN_MIGRATIONS=true`).

### Proxy HTTPS (ejemplo Nginx)

La app móvil exige HTTPS. Nginx recibe 443 y pasa a la API en 3000:

```nginx
server {
  listen 443 ssl;
  server_name wiffe.innovamf.com;

  # ssl_certificate / ssl_certificate_key: Let's Encrypt u otro

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

Con proxy delante, en `.env`: `TRUST_PROXY=true` y vuelve a levantar: `docker compose up -d --build`.

---

## Cómo consume la app el servidor desplegado

La URL va **sin barra final**:

```bash
EXPO_PUBLIC_API_URL=https://wiffe.innovamf.com
```

Dónde se define:

| Entorno | Archivo |
|---|---|
| Desarrollo local | `.env` en la raíz de la app (copia de `.env.example`) |
| APK / EAS | `eas.json` → `EXPO_PUBLIC_API_URL` en cada perfil |

Después de cambiar la URL hay que **reiniciar Metro** o **volver a compilar el APK**. Un APK ya instalado no toma un `.env` nuevo.

Login que usa el desplegado:

- `POST /v1/auth/register` — `{ username, password, email? }`
- `POST /v1/auth/login` — usuario o correo + contraseña
- `POST /v1/auth/google` — `{ idToken }`
- `GET /v1/auth/username-available?username=`
- `POST /v1/auth/refresh` · `POST /v1/auth/logout`

Si `EXPO_PUBLIC_API_URL` está vacío, la app dice que el servidor no está configurado.

---

## Arranque local (desarrollo)

```bash
cp .env.example .env
# POSTGRES_PASSWORD y JWT_SECRET

docker compose up -d --build
curl http://localhost:3000/health
```

| Servicio | Qué es |
|---|---|
| `db` | PostgreSQL 17 (volumen `pgdata`). No se publica al exterior. |
| `api` | API en `${API_PORT:-3000}`. Migra al arrancar. |

Postgres visible en tu PC:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
```

API sin Docker (solo la base en Docker):

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d db
# en .env: DATABASE_URL=postgres://wifeapp:<password>@127.0.0.1:5432/wifeapp
npm install
npm run migrate
npm run dev
```

En el teléfono de la misma red, la app debe usar `http://IP_DE_TU_PC:3000`, no `localhost`.

---

## API (`/v1`, JSON)

Errores: `{ "error": { "code", "message", "details?" } }`.  
Salvo `/health`, `/ready` y `/v1/auth/*`, las rutas llevan `Authorization: Bearer <accessToken>`.

| Método y ruta | Qué hace |
|---|---|
| `POST /v1/auth/register` | Crea cuenta con nombre de usuario |
| `POST /v1/auth/login` | Entra con usuario o correo |
| `POST /v1/auth/refresh` | Rota el refresh token |
| `POST /v1/auth/logout` | Cierra esa sesión |
| `POST /v1/auth/google` | Entra con Google. `needsUsername` si aún no eligió usuario |
| `GET /v1/auth/username-available?username=` | Si el nombre está libre |
| `PUT /v1/me/username` | Fija el nombre de usuario |
| `GET /v1/me` · `POST /v1/me/password` · `DELETE /v1/me` | Cuenta |
| `categories`, `expenses`, `savings-goals`, `watched-apps` | CRUD por usuario |
| `GET /v1/settings` · `PUT /v1/settings` | Preferencias |
| `GET /v1/budget/status?from&to` | Gastado y restante por categoría |
| `GET /health` · `GET /ready` | Liveness / base de datos |

Hoy la app usa el desplegado sobre todo para **login y registro**. El presupuesto sigue en SQLite del teléfono.

---

## Seguridad

- Contraseñas con bcrypt. Refresh tokens hasheados, con rotación.
- CORS cerrado por defecto. Contenedor sin root.
- El código de emergencia **no** se sube al servidor.
- En internet: HTTPS + `TRUST_PROXY=true`. No abras el puerto de Postgres.

---

## Scripts

```bash
npm install
npm run typecheck
npm run smoke          # API en marcha
npm run test:google
```

## Estructura

```
src/app.ts          plugins, errores y rutas
src/routes/         auth, resources, settings, budget
migrations/*.sql    esquema versionado
docker-compose.yml  API + Postgres
.env.example        plantilla de secretos
```
