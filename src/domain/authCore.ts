import * as Crypto from 'expo-crypto';

import { setSetting } from '@/src/db/queries';

export type AuthMode = 'none' | 'guest' | 'account';
export type AuthField = 'email' | 'password' | 'confirm';
export type AuthErrorCode =
  | 'invalid_input'
  | 'invalid_credentials'
  | 'no_account'
  | 'account_exists'
  | 'locked';

/** Error de autenticación con el campo del formulario al que apunta (si aplica). */
export class AuthError extends Error {
  field?: AuthField;
  code: AuthErrorCode;

  constructor(message: string, code: AuthErrorCode, field?: AuthField) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
    this.field = field;
  }
}

/** Almacenamiento clave/valor de cada plataforma (SecureStore o localStorage). */
export type AuthStorage = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
};

const KEY_EMAIL = 'wifeapp_auth_email';
const KEY_HASH = 'wifeapp_auth_password_hash';
const KEY_SALT = 'wifeapp_auth_salt';

/** Mínimo alineado con el servidor (PASSWORD_MIN_LENGTH por defecto). */
export const MIN_PASSWORD_LENGTH = 8;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MS = 30_000;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseAuthMode(value: string | null | undefined): AuthMode {
  if (value === 'guest' || value === 'account') return value;
  return 'none';
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function newSalt(): Promise<string> {
  return bytesToHex(await Crypto.getRandomBytesAsync(16));
}

/** Formato original: sal fija para todos. Solo se usa para validar cuentas antiguas. */
function hashLegacy(password: string): Promise<string> {
  return Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `wifeapp-auth:${password}`
  );
}

/** Formato actual: sal aleatoria por cuenta. */
function hashSalted(password: string, salt: string): Promise<string> {
  return Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `wifeapp-auth:v2:${salt}:${password}`
  );
}

const MIN_NAME_LENGTH = 2;
const MAX_NAME_LENGTH = 40;

/**
 * Identificador de la cuenta local: un nombre (lo normal) o un correo.
 * Se compara sin distinguir mayúsculas ni espacios repetidos.
 */
function assertIdentifier(value: string): string {
  const normalized = value.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!normalized) {
    throw new AuthError('Escribe tu nombre.', 'invalid_input', 'email');
  }
  if (normalized.includes('@')) {
    if (!EMAIL_PATTERN.test(normalized)) {
      throw new AuthError('Escribe un correo válido.', 'invalid_input', 'email');
    }
    return normalized;
  }
  if (normalized.length < MIN_NAME_LENGTH) {
    throw new AuthError(
      `El nombre debe tener al menos ${MIN_NAME_LENGTH} caracteres.`,
      'invalid_input',
      'email'
    );
  }
  if (normalized.length > MAX_NAME_LENGTH) {
    throw new AuthError(
      `El nombre no puede pasar de ${MAX_NAME_LENGTH} caracteres.`,
      'invalid_input',
      'email'
    );
  }
  return normalized;
}

export function createAuthService(storage: AuthStorage) {
  let failedAttempts = 0;
  let lockedUntil = 0;

  const assertNotLocked = () => {
    const wait = lockedUntil - Date.now();
    if (wait > 0) {
      throw new AuthError(
        `Demasiados intentos. Espera ${Math.ceil(wait / 1000)} s e inténtalo de nuevo.`,
        'locked',
        'password'
      );
    }
  };

  const registerFailure = () => {
    failedAttempts += 1;
    if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
      failedAttempts = 0;
      lockedUntil = Date.now() + LOCK_MS;
    }
  };

  const startSession = async (email: string) => {
    await setSetting('authMode', 'account');
    await setSetting('authEmail', email);
  };

  async function readAccount() {
    const [email, hash, salt] = await Promise.all([
      storage.get(KEY_EMAIL),
      storage.get(KEY_HASH),
      storage.get(KEY_SALT),
    ]);
    return { email, hash, salt };
  }

  async function hasLocalAccount(): Promise<boolean> {
    try {
      const { email, hash } = await readAccount();
      return Boolean(email && hash);
    } catch {
      return false;
    }
  }

  async function getLocalAccountEmail(): Promise<string | null> {
    try {
      return (await storage.get(KEY_EMAIL)) ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Crea la cuenta de este dispositivo. Si ya existe una, falla con
   * `account_exists` salvo que se pida reemplazarla de forma explícita.
   */
  async function registerLocalAccount(
    email: string,
    password: string,
    options: { replace?: boolean } = {}
  ): Promise<void> {
    const normalized = assertIdentifier(email);
    const secret = password.trim();
    if (secret.length < MIN_PASSWORD_LENGTH) {
      throw new AuthError(
        `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
        'invalid_input',
        'password'
      );
    }

    const existing = await storage.get(KEY_EMAIL);
    if (existing && !options.replace) {
      throw new AuthError(
        `Ya hay una cuenta guardada en este dispositivo (${existing}).`,
        'account_exists',
        'email'
      );
    }

    const salt = await newSalt();
    const hash = await hashSalted(secret, salt);
    await storage.set(KEY_SALT, salt);
    await storage.set(KEY_HASH, hash);
    await storage.set(KEY_EMAIL, normalized);
    failedAttempts = 0;
    lockedUntil = 0;
    await startSession(normalized);
  }

  async function loginLocalAccount(email: string, password: string): Promise<void> {
    assertNotLocked();
    const normalized = assertIdentifier(email);
    const secret = password.trim();
    if (!secret) {
      throw new AuthError('Escribe tu contraseña.', 'invalid_input', 'password');
    }

    const stored = await readAccount();
    if (!stored.email || !stored.hash) {
      throw new AuthError(
        'No hay una cuenta guardada en este dispositivo. Crea una primero.',
        'no_account'
      );
    }

    const candidate = stored.salt
      ? await hashSalted(secret, stored.salt)
      : await hashLegacy(secret);
    if (stored.email !== normalized || candidate !== stored.hash) {
      registerFailure();
      throw new AuthError(
        'Nombre o contraseña incorrectos.',
        'invalid_credentials',
        'password'
      );
    }

    failedAttempts = 0;
    // Cuentas creadas antes de la sal aleatoria: se actualizan al entrar.
    if (!stored.salt) {
      const salt = await newSalt();
      await storage.set(KEY_SALT, salt);
      await storage.set(KEY_HASH, await hashSalted(secret, salt));
    }
    await startSession(normalized);
  }

  /** Sesión con cuenta del servidor: el identificador es el nombre de usuario (o correo). */
  async function startRemoteSession(username: string): Promise<void> {
    const name = username.trim();
    if (!name) throw new AuthError('Falta el nombre de usuario.', 'invalid_input', 'email');
    await startSession(name);
  }

  /** Borra las credenciales de este dispositivo (los gastos y metas no se tocan). */
  async function resetLocalAccount(): Promise<void> {
    await storage.remove(KEY_EMAIL);
    await storage.remove(KEY_HASH);
    await storage.remove(KEY_SALT);
    failedAttempts = 0;
    lockedUntil = 0;
    await setSetting('authMode', 'none');
    await setSetting('authEmail', '');
  }

  async function continueAsGuest(): Promise<void> {
    await setSetting('authMode', 'guest');
    await setSetting('authEmail', '');
  }

  async function clearAuthSession(): Promise<void> {
    await setSetting('authMode', 'none');
    await setSetting('authEmail', '');
  }

  return {
    hasLocalAccount,
    getLocalAccountEmail,
    registerLocalAccount,
    loginLocalAccount,
    startRemoteSession,
    resetLocalAccount,
    continueAsGuest,
    clearAuthSession,
  };
}
