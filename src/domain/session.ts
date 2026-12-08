import * as SecureStore from 'expo-secure-store';

import { ApiError, apiRequest } from '@/src/domain/api';

const KEY_ACCESS = 'wifeapp_api_access_token';
const KEY_REFRESH = 'wifeapp_api_refresh_token';
const KEY_LAST_LOGIN = 'wifeapp_auth_last_login';

export type ApiTokens = { accessToken: string; refreshToken: string };

export async function saveApiTokens(tokens: ApiTokens): Promise<void> {
  await SecureStore.setItemAsync(KEY_ACCESS, tokens.accessToken);
  await SecureStore.setItemAsync(KEY_REFRESH, tokens.refreshToken);
}

export async function clearApiTokens(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY_ACCESS);
  await SecureStore.deleteItemAsync(KEY_REFRESH);
}

export async function getLastLoginId(): Promise<string | null> {
  try {
    return (await SecureStore.getItemAsync(KEY_LAST_LOGIN)) ?? null;
  } catch {
    return null;
  }
}

export async function setLastLoginId(value: string): Promise<void> {
  await SecureStore.setItemAsync(KEY_LAST_LOGIN, value);
}

export async function clearLastLoginId(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY_LAST_LOGIN);
}

/** Petición autenticada; si el access token venció, renueva una vez y reintenta. */
export async function authedRequest<T>(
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
    const fresh = await apiRequest<ApiTokens>('POST', '/v1/auth/refresh', {
      body: { refreshToken: refresh },
    });
    await saveApiTokens(fresh);
    return apiRequest<T>(method, path, { body, token: fresh.accessToken });
  }
}
