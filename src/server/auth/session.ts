import { jwt } from '@elysiajs/jwt';
import { eq } from 'drizzle-orm';
import { users } from '../../../drizzle/schema';
import type { Database } from '../db';

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
}

export interface SessionVerifier {
  verify: (token?: string) => Promise<false | Record<string, unknown>>;
}

export const SESSION_MAX_AGE_SECONDS = 7 * 86400;

const DEVELOPMENT_SECRET = 'your-secret-key';

const PUBLISHED_SECRETS = new Set([
  DEVELOPMENT_SECRET,
  'your-secret-key-change-this',
  'your-jwt-secret-here-change-in-production',
  'local-dev-secret-change-in-production'
]);

export function resolveSessionSecret(): string {
  const secret = process.env.JWT_SECRET;

  if (process.env.NODE_ENV !== 'production') return secret || DEVELOPMENT_SECRET;

  if (!secret || PUBLISHED_SECRETS.has(secret)) {
    throw new Error('JWT_SECRET must be set to a private value in production');
  }

  return secret;
}

export const sessionJwt = () =>
  jwt({ name: 'jwt', secret: resolveSessionSecret(), exp: `${SESSION_MAX_AGE_SECONDS}s` });

export const sessionCookie = (value: string) => ({
  value,
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  maxAge: SESSION_MAX_AGE_SECONDS,
  path: '/'
});

export async function readSessionUser(
  token: unknown,
  verifier: SessionVerifier,
  db: Database
): Promise<AuthUser | null> {
  if (typeof token !== 'string' || !token) return null;

  const claims = await verifier.verify(token);
  if (!claims || typeof claims.userId !== 'string' || typeof claims.exp !== 'number') return null;

  const [user] = await db.select().from(users).where(eq(users.id, claims.userId));

  return user ? { id: user.id, email: user.email, name: user.name } : null;
}
