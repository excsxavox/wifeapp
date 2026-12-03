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
  | { kind: 'needsUsername'; email: string; name: string | null };

export type UsernameStatus =
  | { state: 'available' }
  | { state: 'taken' }
  | { state: 'reserved' }
  | { state: 'invalid'; message: string };

const UNAVAILABLE = 'Google solo está disponible en la app del teléfono.';

export function isGoogleConfigured(): boolean {
  return false;
}

export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  throw new GoogleAuthError(UNAVAILABLE, 'unavailable');
}

export async function checkUsernameAvailable(_username: string): Promise<UsernameStatus> {
  throw new GoogleAuthError(UNAVAILABLE, 'unavailable');
}

export async function claimUsername(_username: string): Promise<string> {
  throw new GoogleAuthError(UNAVAILABLE, 'unavailable');
}
