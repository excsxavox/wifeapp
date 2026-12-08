import { ApiError, apiRequest, isApiConfigured } from '@/src/domain/api';
import { AuthError, startRemoteSession } from '@/src/domain/auth';
import {
  clearApiTokens,
  clearLastLoginId,
  getLastLoginId,
  saveApiTokens,
  setLastLoginId,
} from '@/src/domain/session';
import { validateUsernameFormat } from '@/src/domain/username';

/** Mínimo del servidor (PASSWORD_MIN_LENGTH por defecto). */
export const REMOTE_PASSWORD_MIN = 8;

type AuthUser = { id: string; email: string | null; username: string | null };
type AuthResponse = {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
};

function mapApiError(error: unknown, fallbackField?: 'email' | 'password'): never {
  if (error instanceof ApiError) {
    if (error.code === 'not_configured' || error.code === 'network') {
      throw new AuthError(error.message, 'invalid_input');
    }
    if (error.code === 'USERNAME_TAKEN' || error.code === 'USERNAME_RESERVED') {
      throw new AuthError(error.message, 'account_exists', 'email');
    }
    if (error.code === 'EMAIL_TAKEN') {
      throw new AuthError(error.message, 'account_exists', 'email');
    }
    if (error.code === 'INVALID_CREDENTIALS') {
      throw new AuthError(error.message, 'invalid_credentials', 'password');
    }
    if (error.code === 'VALIDATION_ERROR') {
      const field = /contraseña|password/i.test(error.message) ? 'password' : fallbackField;
      throw new AuthError(error.message, 'invalid_input', field);
    }
    throw new AuthError(error.message, 'invalid_input', fallbackField);
  }
  throw error instanceof Error
    ? new AuthError(error.message, 'invalid_input')
    : new AuthError('No se pudo completar la operación.', 'invalid_input');
}

function displayName(user: AuthUser, fallback: string): string {
  return user.username || user.email || fallback;
}

async function finishRemoteAuth(auth: AuthResponse, loginId: string): Promise<string> {
  await saveApiTokens(auth);
  const name = displayName(auth.user, loginId);
  await startRemoteSession(name);
  await setLastLoginId(loginId.trim());
  return name;
}

export async function hasRememberedAccount(): Promise<boolean> {
  return Boolean(await getLastLoginId());
}

export async function getRememberedLoginId(): Promise<string | null> {
  return getLastLoginId();
}

/** Crea cuenta en el servidor con nombre de usuario (+ correo opcional). */
export async function registerRemoteAccount(
  username: string,
  password: string,
  options: { email?: string } = {}
): Promise<string> {
  if (!isApiConfigured()) {
    throw new AuthError(
      'El servidor no está configurado en esta versión de la app.',
      'invalid_input'
    );
  }
  const formatError = validateUsernameFormat(username);
  if (formatError) throw new AuthError(formatError, 'invalid_input', 'email');
  const secret = password.trim();
  if (secret.length < REMOTE_PASSWORD_MIN) {
    throw new AuthError(
      `La contraseña debe tener al menos ${REMOTE_PASSWORD_MIN} caracteres.`,
      'invalid_input',
      'password'
    );
  }

  let auth: AuthResponse;
  try {
    auth = await apiRequest<AuthResponse>('POST', '/v1/auth/register', {
      body: {
        username: username.trim(),
        password: secret,
        ...(options.email ? { email: options.email.trim() } : {}),
      },
    });
  } catch (error) {
    mapApiError(error, 'email');
  }
  return finishRemoteAuth(auth, username.trim());
}

/** Entra con nombre de usuario o correo. */
export async function loginRemoteAccount(login: string, password: string): Promise<string> {
  if (!isApiConfigured()) {
    throw new AuthError(
      'El servidor no está configurado en esta versión de la app.',
      'invalid_input'
    );
  }
  const identifier = login.trim();
  if (!identifier) {
    throw new AuthError('Escribe tu nombre de usuario o correo.', 'invalid_input', 'email');
  }
  const secret = password.trim();
  if (!secret) {
    throw new AuthError('Escribe tu contraseña.', 'invalid_input', 'password');
  }

  let auth: AuthResponse;
  try {
    auth = await apiRequest<AuthResponse>('POST', '/v1/auth/login', {
      body: { login: identifier, password: secret },
    });
  } catch (error) {
    mapApiError(error, 'password');
  }
  return finishRemoteAuth(auth, identifier);
}

export async function clearRemoteSession(): Promise<void> {
  await clearApiTokens();
  await clearLastLoginId();
}
