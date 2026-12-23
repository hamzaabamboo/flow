import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Elysia } from 'elysia';
import { db } from '../../db';
import { asMock } from '../../../test/mocks/api';
import { sessionJwt } from '../session';
import { isTrustedOrigin, socketAuth } from '../socket';

vi.mock('../../db', () => ({ db: { select: vi.fn() } }));

const user = { id: 'u1', email: 'owner@example.com', name: 'Owner' };

const app = new Elysia().use(socketAuth).get('/ws', ({ socketUser }) => socketUser);

const connect = (headers: Record<string, string> = {}, path = '/ws') => {
  const request = new Request(`http://localhost${path}`);
  Object.entries(headers).forEach(([name, value]) => request.headers.append(name, value));
  return app.handle(request);
};

const forged = [{ alg: 'none' }, { userId: user.id }]
  .map((part) => btoa(JSON.stringify(part)))
  .concat('x')
  .join('.');

describe('live socket authentication', () => {
  beforeEach(() => {
    asMock(db.select).mockReturnValue({
      from: () => ({ where: () => Promise.resolve([user]) })
    });
  });

  it('refuses anonymous connections', async () => {
    expect((await connect()).status).toBe(401);
  });

  it('refuses unsigned tokens in the cookie and in the URL', async () => {
    expect((await connect({ Cookie: `auth=${forged}` })).status).toBe(401);
    expect((await connect({}, `/ws?token=${forged}`)).status).toBe(401);
  });

  it('accepts a signed session, but not from a foreign origin', async () => {
    const token = await sessionJwt().decorator.jwt.sign({ userId: user.id });
    const Cookie = `auth=${token}`;

    expect(await (await connect({ Cookie })).json()).toEqual(user);
    expect((await connect({ Cookie, Origin: 'https://evil.example' })).status).toBe(403);
  });

  it('only trusts its own origins', () => {
    vi.stubEnv('FRONTEND_URL', 'https://flow.example.com');

    expect(isTrustedOrigin(null, 'http://127.0.0.1:5151/ws')).toBe(true);
    expect(isTrustedOrigin('https://flow.example.com', 'http://127.0.0.1:5151/ws')).toBe(true);
    expect(isTrustedOrigin('http://localhost:3000', 'http://localhost:3000/ws')).toBe(true);
    expect(isTrustedOrigin('https://other.example.com', 'http://127.0.0.1:5151/ws')).toBe(false);
    expect(isTrustedOrigin('null', 'http://127.0.0.1:5151/ws')).toBe(false);

    vi.unstubAllEnvs();
  });
});
