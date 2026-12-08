import { ApiError, apiRequest } from '@/src/domain/api';

const KEY_ACCESS = 'wifeapp_api_access_token';
const KEY_REFRESH = 'wifeapp_api_refresh_token';
const KEY_LAST_LOGIN = 'wifeapp_auth_last_login';

export type ApiTokens = { accessToken: string; refreshToken: string };

function storeGet(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function storeSet(key: string, value: string) {
  globalThis.localStorage?.setItem(key, value);
}

function storeRemove(key: string) {
  globalThis.localStorage?.removeItem(key);
}

export async function saveApiTokens(tokens: ApiTokens): Promise<void> {
  storeSet(KEY_ACCESS, tokens.accessToken);
  storeSet(KEY_REFRESH, tokens.refreshToken);
}

export async function clearApiTokens(): Promise<void> {
  storeRemove(KEY_ACCESS);
  storeRemove(KEY_REFRESH);
}

export async function getLastLoginId(): Promise<string | null> {
  return storeGet(KEY_LAST_LOGIN);
}

export async function setLastLoginId(value: string): Promise<void> {
  storeSet(KEY_LAST_LOGIN, value);
}

export async function clearLastLoginId(): Promise<void> {
  storeRemove(KEY_LAST_LOGIN);
}

export async function authedRequest<T>(
  method: 'GET' | 'PUT' | 'POST' | 'DELETE',
  path: string,
  body?: unknown
): Promise<T> {
  const access = storeGet(KEY_ACCESS);
  try {
    if (!access) throw new ApiError('Sesión expirada', 401, 'UNAUTHORIZED');
    return await apiRequest<T>(method, path, { body, token: access });
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    const refresh = storeGet(KEY_REFRESH);
    if (!refresh) throw error;
    const fresh = await apiRequest<ApiTokens>('POST', '/v1/auth/refresh', {
      body: { refreshToken: refresh },
    });
    await saveApiTokens(fresh);
    return apiRequest<T>(method, path, { body, token: fresh.accessToken });
  }
}
