-- Nombre de usuario único y acceso con Google.
-- Las cuentas de Google no tienen contraseña, así que password_hash pasa a ser opcional.

ALTER TABLE users
  ALTER COLUMN password_hash DROP NOT NULL,
  ADD COLUMN username   text,
  ADD COLUMN google_sub text;

ALTER TABLE users
  ADD CONSTRAINT users_username_format
    CHECK (username IS NULL OR username ~ '^[A-Za-z0-9_.]{3,20}$'),
  ADD CONSTRAINT users_auth_method
    CHECK (password_hash IS NOT NULL OR google_sub IS NOT NULL);

-- Único sin distinguir mayúsculas ("Maria" y "maria" son el mismo usuario).
CREATE UNIQUE INDEX users_username_key ON users (lower(username)) WHERE username IS NOT NULL;
CREATE UNIQUE INDEX users_google_sub_key ON users (google_sub) WHERE google_sub IS NOT NULL;
