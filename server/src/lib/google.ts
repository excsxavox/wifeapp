import { createRemoteJWKSet, jwtVerify } from 'jose';

import { HttpError } from './errors.js';

export type GoogleIdentity = {
  /** Identificador estable de la cuenta de Google (claim `sub`). */
  sub: string;
  email: string;
  name: string | null;
};

export type GoogleVerifier = (idToken: string) => Promise<GoogleIdentity>;

const GOOGLE_JWKS_URL = new URL('https://www.googleapis.com/oauth2/v3/certs');
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

/** Verifica el idToken de Google (firma, emisor, audiencia, caducidad y correo verificado). */
export function createGoogleVerifier(clientIds: string[]): GoogleVerifier {
  const jwks = createRemoteJWKSet(GOOGLE_JWKS_URL);

  return async (idToken) => {
    if (clientIds.length === 0) {
      throw new HttpError(503, 'GOOGLE_NOT_CONFIGURED', 'El acceso con Google no está configurado');
    }
    try {
      const { payload } = await jwtVerify(idToken, jwks, {
        issuer: GOOGLE_ISSUERS,
        audience: clientIds,
      });
      if (!payload.sub || typeof payload.email !== 'string' || payload.email_verified !== true) {
        throw new Error('Token sin correo verificado');
      }
      return {
        sub: payload.sub,
        email: payload.email.trim().toLowerCase(),
        name: typeof payload.name === 'string' ? payload.name : null,
      };
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(401, 'INVALID_GOOGLE_TOKEN', 'No se pudo verificar tu cuenta de Google');
    }
  };
}
