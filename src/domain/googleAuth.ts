import * as SecureStore from 'expo-secure-store';

import { ApiError, apiRequest } from '@/src/domain/api';
import { startGoogleSession } from '@/src/domain/auth';
import { validateUsernameFormat } from '@/src/domain/username';

/** ID de cliente OAuth "Web" de Google Cloud (termina en .apps.googleusercontent.com). */
const WEB_CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '').trim();
/** Solo iOS: ID de cliente OAuth de tipo iOS. */
const IOS_CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '').trim();

const KEY_ACCESS = 'wifeapp_api_access_token';
const KEY_REFRESH = 'wifeapp_api_refresh_token';

export type GoogleAuthErrorCode = 'not_configured' | 'unavailable' | 'failed';

export class GoogleAuthError extends Error {
  code: GoogleAuthErrorCode;

  constructor(message: string, code: GoogleAuthErrorCode) {
    super(message);
    this.name = 'GoogleAuthError';
    this.code = code;
  }
}

export type GoogleSignInResult =
  | { kind: 'cancelled' }
  | { kind: 'signedIn'; username: string }
  /** Cuenta nueva: falta elegir el nombre de usuario (la sesión aún no se abrió). */
  | { kind: 'needsUsername'; email: string; name: string | null };

export type UsernameStatus =
  | { state: 'available' }
  | { state: 'taken' }
  | { state: 'reserved' }
  | { state: 'invalid'; message: string };

type GoogleModule = typeof import('react-native-nitro-google-signin');

type AuthResponse = {
  user: { id: string; email: string; username: string | null };
  needsUsername: boolean;
  accessToken: string;
  refreshToken: string;
};

function loadGoogleModule(): GoogleModule {
  try {
    // Carga diferida: si la app instalada es anterior al módulo nativo, no se cae al abrir.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-nitro-google-signin') as GoogleModule;
  } catch {
    throw new GoogleAuthError(
      'Esta versión de la app aún no incluye el inicio de sesión con Google. Instala la versión nueva.',
      'unavailable'
    );
  }
}

export function isGoogleConfigured(): boolean {
  return WEB_CLIENT_ID.length > 0;
}

function describeNativeError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  switch (code) {
    case 'PLAY_SERVICES_NOT_AVAILABLE':
      return 'Google Play Services no está disponible o está desactualizado en este teléfono.';
    case 'DEVELOPER_ERROR':
      return 'Google rechazó la configuración de la app (revisa el SHA-1 y el nombre del paquete en Google Cloud).';
    case 'IN_PROGRESS':
      return 'Ya hay un inicio de sesión en curso.';
    default:
      return error instanceof Error && error.message
        ? error.message
        : 'No se pudo iniciar sesión con Google.';
  }
}

async function saveTokens(tokens: { accessToken: string; refreshToken: string }) {
  await SecureStore.setItemAsync(KEY_ACCESS, tokens.accessToken);
  await SecureStore.setItemAsync(KEY_REFRESH, tokens.refreshToken);
}

/** Petición con sesión; si el token venció, lo renueva una vez y reintenta. */
async function authedRequest<T>(
  method: 'GET' | 'PUT' | 'POST' | 'DELETE',
  path: string,
  body?: unknown
): Promise<T> {
  const access = await SecureStore.getItemAsync(KEY_ACCESS);
  try {
    if (!access) throw new ApiError('Sesión expirada', 401, 'UNAUTHORIZED');
    return await apiRequest<T>(method, path, { body, token: access });
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    const refresh = await SecureStore.getItemAsync(KEY_REFRESH);
    if (!refresh) throw error;
    const fresh = await apiRequest<{ accessToken: string; refreshToken: string }>(
      'POST',
      '/v1/auth/refresh',
      { body: { refreshToken: refresh } }
    );
    await saveTokens(fresh);
    return apiRequest<T>(method, path, { body, token: fresh.accessToken });
  }
}

/**
 * Inicia sesión con Google. El servidor verifica el idToken; si la cuenta ya tiene
 * nombre de usuario se abre la sesión, y si no, devuelve `needsUsername`.
 */
export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  if (!isGoogleConfigured()) {
    throw new GoogleAuthError(
      'Falta configurar Google (EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID). Mientras tanto usa tu cuenta WifeApp.',
      'not_configured'
    );
  }

  const { GoogleOneTapSignIn, isSuccessResponse, isNoSavedCredentialFoundResponse } =
    loadGoogleModule();

  let idToken: string;
  let email: string | null;
  let name: string | null;
  try {
    GoogleOneTapSignIn.configure({
      webClientId: WEB_CLIENT_ID,
      iosClientId: IOS_CLIENT_ID || null,
    });
    await GoogleOneTapSignIn.checkPlayServices();

    let response = await GoogleOneTapSignIn.signIn();
    if (isNoSavedCredentialFoundResponse(response)) {
      response = await GoogleOneTapSignIn.createAccount();
    }
    if (isNoSavedCredentialFoundResponse(response)) {
      response = await GoogleOneTapSignIn.presentExplicitSignIn();
    }
    if (!isSuccessResponse(response)) return { kind: 'cancelled' };

    idToken = response.data.idToken;
    email = response.data.user.email;
    name = response.data.user.name ?? response.data.user.givenName ?? null;
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code: unknown }).code)
        : '';
    if (code === 'SIGN_IN_CANCELLED') return { kind: 'cancelled' };
    throw new GoogleAuthError(describeNativeError(error), 'failed');
  }

  let auth: AuthResponse;
  try {
    auth = await apiRequest<AuthResponse>('POST', '/v1/auth/google', { body: { idToken } });
  } catch (error) {
    throw new GoogleAuthError(
      error instanceof Error ? error.message : 'No se pudo validar tu cuenta de Google.',
      'failed'
    );
  }
  await saveTokens(auth);

  if (auth.needsUsername || !auth.user.username) {
    return { kind: 'needsUsername', email: auth.user.email || email || '', name };
  }
  await startGoogleSession(auth.user.username);
  return { kind: 'signedIn', username: auth.user.username };
}

/** ¿Está libre este nombre? Valida el formato en el teléfono y la disponibilidad en el servidor. */
export async function checkUsernameAvailable(username: string): Promise<UsernameStatus> {
  const message = validateUsernameFormat(username);
  if (message) return { state: 'invalid', message };
  const result = await apiRequest<{ available: boolean; reason?: 'invalid' | 'taken' | 'reserved' }>(
    'GET',
    `/v1/auth/username-available?username=${encodeURIComponent(username.trim())}`
  );
  if (result.available) return { state: 'available' };
  if (result.reason === 'reserved') return { state: 'reserved' };
  if (result.reason === 'invalid') {
    return { state: 'invalid', message: validateUsernameFormat(username) ?? 'Nombre no válido.' };
  }
  return { state: 'taken' };
}

/** Guarda el nombre de usuario en el servidor y abre la sesión. */
export async function claimUsername(username: string): Promise<string> {
  const name = username.trim();
  const message = validateUsernameFormat(name);
  if (message) throw new GoogleAuthError(message, 'failed');
  const saved = await authedRequest<{ username: string }>('PUT', '/v1/me/username', { username: name });
  await startGoogleSession(saved.username);
  return saved.username;
}
