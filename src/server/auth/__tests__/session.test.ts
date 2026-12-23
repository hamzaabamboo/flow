import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignJWT } from 'jose';
import type { Database } from '../../db';
import { readSessionUser, resolveSessionSecret, sessionJwt } from '../session';

const user = { id: 'u1', email: 'owner@example.com', name: 'Owner' };

const dbReturning = (rows: unknown[]) =>
  ({
    select: () => ({ from: () => ({ where: () => Promise.resolve(rows) }) })
  }) as unknown as Database;

const signWith = (secret: string, claims: Record<string, unknown>, expires?: string) => {
  const token = new SignJWT(claims).setProtectedHeader({ alg: 'HS256' });
  if (expires) token.setExpirationTime(expires);
  return token.sign(new TextEncoder().encode(secret));
};

describe('session', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('JWT_SECRET', 'a-private-test-secret');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const verifier = () => sessionJwt().decorator.jwt;

  it('issues tokens that expire', async () => {
    const token = await verifier().sign({ userId: user.id });
    const claims = await verifier().verify(token);

    expect(claims && claims.exp && claims.iat && claims.exp - claims.iat).toBe(7 * 86400);
  });

  it('accepts its own token and returns the current user', async () => {
    const token = await verifier().sign({ userId: user.id });

    await expect(readSessionUser(token, verifier(), dbReturning([user]))).resolves.toEqual(user);
    await expect(readSessionUser(token, verifier(), dbReturning([]))).resolves.toBeNull();
  });

  it.each([
    ['no token', async () => undefined],
    ['another signature', () => signWith('someone-else', { userId: user.id }, '1h')],
    ['no expiry', () => signWith('a-private-test-secret', { userId: user.id })],
    ['an expired token', () => signWith('a-private-test-secret', { userId: user.id }, '-1s')],
    ['no user ID', () => signWith('a-private-test-secret', { state: 'x' }, '1h')]
  ])('rejects %s', async (_label, makeToken) => {
    const token = await makeToken();

    await expect(readSessionUser(token, verifier(), dbReturning([user]))).resolves.toBeNull();
  });

  it.each(['', 'your-secret-key', 'your-jwt-secret-here-change-in-production'])(
    'refuses to start in production with the secret %j',
    (secret) => {
      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('JWT_SECRET', secret);

      expect(() => resolveSessionSecret()).toThrow('JWT_SECRET');
    }
  );
});
