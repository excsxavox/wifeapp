import * as SecureStore from 'expo-secure-store';

import { createAuthService } from '@/src/domain/authCore';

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
  startGoogleSession,
  resetLocalAccount,
  continueAsGuest,
  clearAuthSession,
} = service;
