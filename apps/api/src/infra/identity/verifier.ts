import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { IdentityProvider } from '@bottega/shared';
import { NotEnabled, Unauthorized } from '../../lib/errors';

export interface VerifiedIdentity {
  subject: string;
  email: string | null;
  emailVerified: boolean;
  nonce: string | null;
}

/** Verifica gli `id_token` di Sign in with Apple e Google lato server. */
export interface IdentityVerifier {
  verify(provider: IdentityProvider, idToken: string): Promise<VerifiedIdentity>;
}

const PROVIDERS = {
  apple: { jwks: 'https://appleid.apple.com/auth/keys', issuers: ['https://appleid.apple.com'] },
  google: {
    jwks: 'https://www.googleapis.com/oauth2/v3/certs',
    issuers: ['https://accounts.google.com', 'accounts.google.com'],
  },
} as const;

export class JwksIdentityVerifier implements IdentityVerifier {
  private readonly keys = new Map<IdentityProvider, JWTVerifyGetKey>();

  constructor(private readonly audiences: Record<IdentityProvider, string[]>) {}

  async verify(provider: IdentityProvider, idToken: string): Promise<VerifiedIdentity> {
    const audience = this.audiences[provider];
    if (!audience.length) throw NotEnabled(`Accesso con ${provider === 'apple' ? 'Apple' : 'Google'} non configurato`);
    let jwks = this.keys.get(provider);
    if (!jwks) {
      jwks = createRemoteJWKSet(new URL(PROVIDERS[provider].jwks));
      this.keys.set(provider, jwks);
    }
    try {
      const { payload } = await jwtVerify(idToken, jwks, {
        issuer: [...PROVIDERS[provider].issuers],
        audience,
      });
      if (!payload.sub) throw new Error('sub mancante');
      const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : null;
      const ev = payload.email_verified;
      return {
        subject: payload.sub,
        email,
        emailVerified: ev === true || ev === 'true',
        nonce: typeof payload.nonce === 'string' ? payload.nonce : null,
      };
    } catch {
      throw Unauthorized('Accesso non riuscito: token non valido');
    }
  }
}

/** Solo test e demo: token nel formato `fake:<provider>:<subject>:<email>`. */
export class FakeIdentityVerifier implements IdentityVerifier {
  async verify(provider: IdentityProvider, idToken: string): Promise<VerifiedIdentity> {
    const [prefix, p, subject, email] = idToken.split(':');
    if (prefix !== 'fake' || p !== provider || !subject) throw Unauthorized('Accesso non riuscito: token non valido');
    return { subject, email: email || null, emailVerified: !!email, nonce: null };
  }
}
