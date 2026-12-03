-- Esquema inicial de WifeApp Core.
-- Todas las tablas de datos son por usuario y usan borrado lógico (deleted_at)
-- para que los clientes offline puedan sincronizar con ?since=.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (lower(email));

CREATE TABLE refresh_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);

CREATE TABLE categories (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name          text NOT NULL,
  monthly_limit numeric(12,2) NOT NULL DEFAULT 0 CHECK (monthly_limit >= 0),
  color         text NOT NULL DEFAULT '#9B9F85',
  sort_order    integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);
CREATE UNIQUE INDEX categories_user_name_key
  ON categories (user_id, lower(name)) WHERE deleted_at IS NULL;
CREATE INDEX categories_user_updated_idx ON categories (user_id, updated_at);

CREATE TABLE expenses (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id  uuid NOT NULL REFERENCES categories(id),
  amount       numeric(12,2) NOT NULL CHECK (amount > 0),
  reason       text NOT NULL DEFAULT '',
  source       text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'gate', 'emergency')),
  app_package  text,
  spent_at     timestamptz NOT NULL DEFAULT now(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz
);
CREATE INDEX expenses_user_spent_idx ON expenses (user_id, spent_at DESC);
CREATE INDEX expenses_user_updated_idx ON expenses (user_id, updated_at);
CREATE INDEX expenses_category_idx ON expenses (category_id);

CREATE TABLE savings_goals (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name          text NOT NULL,
  target_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (target_amount >= 0),
  saved_amount  numeric(12,2) NOT NULL DEFAULT 0 CHECK (saved_amount >= 0),
  color         text NOT NULL DEFAULT '#9B9F85',
  icon          text NOT NULL DEFAULT '✈️',
  target_date   date,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);
CREATE INDEX savings_goals_user_updated_idx ON savings_goals (user_id, updated_at);

CREATE TABLE watched_apps (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label           text NOT NULL,
  android_package text NOT NULL,
  enabled         boolean NOT NULL DEFAULT true,
  category_id     uuid REFERENCES categories(id) ON DELETE SET NULL,
  kind            text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz
);
CREATE UNIQUE INDEX watched_apps_user_package_key
  ON watched_apps (user_id, android_package) WHERE deleted_at IS NULL;
CREATE INDEX watched_apps_user_updated_idx ON watched_apps (user_id, updated_at);

-- Preferencias clave/valor (moneda, día de reinicio, compañero, rango KDA...).
-- El código de emergencia NO se guarda aquí: se queda en el dispositivo.
CREATE TABLE user_settings (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key        text NOT NULL,
  value      text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);

CREATE TRIGGER users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER categories_updated_at BEFORE UPDATE ON categories
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER expenses_updated_at BEFORE UPDATE ON expenses
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER savings_goals_updated_at BEFORE UPDATE ON savings_goals
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER watched_apps_updated_at BEFORE UPDATE ON watched_apps
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER user_settings_updated_at BEFORE UPDATE ON user_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
