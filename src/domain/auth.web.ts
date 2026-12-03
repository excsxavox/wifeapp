import { createAuthService } from '@/src/domain/authCore';

export {
  AuthError,
  MIN_PASSWORD_LENGTH,
  normalizeEmail,
  parseAuthMode,
} from '@/src/domain/authCore';
export type { AuthErrorCode, AuthField, AuthMode } from '@/src/domain/authCore';

// En web no hay SecureStore: se usa localStorage (solo para desarrollo/pruebas).
const service = createAuthService({
  get: async (key) => {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  },
  set: async (key, value) => {
    globalThis.localStorage?.setItem(key, value);
  },
  remove: async (key) => {
    globalThis.localStorage?.removeItem(key);
  },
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
