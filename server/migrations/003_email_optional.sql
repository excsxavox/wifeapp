-- El correo pasa a ser opcional: las cuentas WifeApp entran con nombre de usuario.
-- Las de Google siguen trayendo correo verificado.

ALTER TABLE users ALTER COLUMN email DROP NOT NULL;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_auth_method;
ALTER TABLE users
  ADD CONSTRAINT users_auth_method CHECK (
    password_hash IS NOT NULL OR google_sub IS NOT NULL
  );
