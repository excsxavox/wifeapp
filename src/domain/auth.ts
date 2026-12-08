import * as SecureStore from 'expo-secure-store';

import { createAuthService } from '@/src/domain/authCore';
import { clearApiTokens, clearLastLoginId } from '@/src/domain/session';

export {
  AuthError,
  MIN_PASSWORD_LENGTH,
  normalizeEmail,
  parseAuthMode,
} from '@/src/domain/authCore';
export type { AuthErrorCode, AuthField, AuthMode } from '@/src/domain/authCore';

const service = createAuthService({
  get: (key) => SecureStore.getItemAsync(key),
  set: (key, value) => SecureStore.setItemAsync(key, value),
  remove: (key) => SecureStore.deleteItemAsync(key),
});

export const {
  hasLocalAccount,
  getLocalAccountEmail,
  registerLocalAccount,
  loginLocalAccount,
  startRemoteSession,
  continueAsGuest,
} = service;

export async function resetLocalAccount(): Promise<void> {
  await service.resetLocalAccount();
  await clearApiTokens();
  await clearLastLoginId();
}

export async function clearAuthSession(): Promise<void> {
  await service.clearAuthSession();
  await clearApiTokens();
}
