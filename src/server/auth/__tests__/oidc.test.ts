import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Elysia } from 'elysia';
import { resolveHamAuthUser } from '../accounts';
import { validateHamAuthToken } from '../hamauth-utils';
import { oidcAuth, toLocalPath } from '../oidc';
import { sessionJwt } from '../session';

vi.mock('../../db', () => ({ db: {} }));
vi.mock('../accounts', () => ({ resolveHamAuthUser: vi.fn() }));
vi.mock('../hamauth-utils', () => ({
  HAMAUTH_CONFIG: { issuer: 'https://auth.example.com', clientId: 'hamflow', clientSecret: 's' },
  validateHamAuthToken: vi.fn()
}));

let issued: Record<string, { value?: unknown; maxAge?: number }> = {};

// The test DOM removes Set-Cookie from responses, so cookies are read before they are serialized
const app = new Elysia()
  .onAfterHandle(({ set }) => {
    issued = { ...set.cookie };
  })
  .use(oidcAuth);

const send = (path: string, cookie?: string, method = 'GET') => {
  const request = new Request(`http://localhost${path}`, { method });
  if (cookie) request.headers.append('Cookie', cookie);
  return app.handle(request);
};

const startLogin = async (returnUrl: string) => {
  const response = await send(`/api/auth/login?returnUrl=${encodeURIComponent(returnUrl)}`);
  const state = new URL(response.headers.get('location') ?? '').searchParams.get('state');
  return { state, cookie: `oidc_login=${issued.oidc_login.value}` };
};

describe('HamAuth sign-in', () => {
  beforeEach(() => {
    vi.mocked(validateHamAuthToken).mockResolvedValue({ sub: 's1', email: 'owner@example.com' });
    vi.mocked(resolveHamAuthUser).mockResolvedValue({
      id: 'u1',
      email: 'owner@example.com',
      name: 'Owner'
    } as Awaited<ReturnType<typeof resolveHamAuthUser>>);
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ access_token: 'access' })
    }) as unknown as typeof fetch;
  });

  it('signs in with an expiring session and returns to the requested page', async () => {
    const { state, cookie } = await startLogin('/agenda?date=2026-12-25');
    const response = await send(`/api/auth/callback?code=c&state=${state}`, cookie);
    const claims = await sessionJwt().decorator.jwt.verify(String(issued.auth.value));

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/agenda?date=2026-12-25');
    expect(claims && claims.exp).toBeTypeOf('number');
  });

  it('starts again after a callback that this browser did not start or the owner refused', async () => {
    const { state, cookie } = await startLogin('/');
    const other = await startLogin('/');
    const expectNewStart = async (query: string, sentCookie?: string) => {
      const response = await send(`/api/auth/callback?${query}`, sentCookie);
      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toBe('/login');
      expect(issued.auth?.value).toBeUndefined();
      expect(issued.oidc_login?.maxAge).not.toBe(0);
    };

    await expectNewStart(`code=c&state=${state}`);
    await expectNewStart(`code=c&state=${state}`, other.cookie);
    await expectNewStart(`error=access_denied&state=${state}`, cookie);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['/tasks?view=list#top', '/tasks?view=list#top'],
    ['https://evil.example', '/'],
    ['//evil.example/path', '/'],
    ['/\\evil.example', '/'],
    ['/..//evil.example', '/evil.example'],
    ['javascript:alert(1)', '/']
  ])('turns the return address %s into %s', (input, expected) => {
    expect(toLocalPath(input)).toBe(expected);
  });

  it('does not send the session token to HamAuth on logout', async () => {
    const response = await send('/api/auth/logout', 'auth=session-token', 'POST');
    const location = response.headers.get('location') ?? '';

    expect(location).toContain('client_id=hamflow');
    expect(location).not.toContain('session-token');
  });
});
