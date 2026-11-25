import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { AppError } from '../errors.js';
import type { TokenAudience } from './identity.js';

export interface TokenVerifierOptions {
  jwksUrl: string;
  issuer: string;
  /** Seconds of clock difference accepted on exp and nbf. Default 30. */
  clockSkewSeconds?: number;
  /** Minimum time between key set downloads forced by an unknown kid. Default 30 s. */
  cooldownMs?: number;
}

export interface TokenVerifier {
  verify(token: string, audience: TokenAudience): Promise<JWTPayload>;
}

const TEN_MINUTES_MS = 10 * 60 * 1000;

/**
 * Verifies ES256 access tokens against the identity JWKS. Keys are cached 10 minutes and a token
 * with an unknown kid triggers one new download. Any failure is 401 session_expired.
 */
export function createTokenVerifier(options: TokenVerifierOptions): TokenVerifier {
  const keys = createRemoteJWKSet(new URL(options.jwksUrl), {
    cacheMaxAge: TEN_MINUTES_MS,
    cooldownDuration: options.cooldownMs ?? 30_000,
  });
  return {
    async verify(token, audience) {
      try {
        const { payload } = await jwtVerify(token, keys, {
          algorithms: ['ES256'],
          issuer: options.issuer,
          audience,
          clockTolerance: options.clockSkewSeconds ?? 30,
        });
        return payload;
      } catch {
        throw new AppError('session_expired', 'Session expired');
      }
    },
  };
}
