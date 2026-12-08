import { createAuthService } from '@/src/domain/authCore';
import { clearApiTokens, clearLastLoginId } from '@/src/domain/session';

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
