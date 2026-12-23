import crypto from 'crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Elysia } from 'elysia';
import { asMock } from '../../../test/mocks/api';
import { db } from '../../db';
import { handleRequestError } from '../../error-handler';
import { webhookRoutes } from '../webhook';

vi.mock('../../db', () => ({ db: { insert: vi.fn() } }));
vi.mock('../../websocket', () => ({ wsManager: { broadcastInboxUpdate: vi.fn() } }));

const app = new Elysia().onError(handleRequestError).use(webhookRoutes);

const senders = [
  {
    path: '/webhook/hambot',
    header: 'x-hambot-signature',
    prefix: '',
    variable: 'HAMBOT_WEBHOOK_SECRET',
    body: '{"message": {"text": "\\u7267\u5834", "extra": 1}, "userId": "u1"}'
  },
  {
    path: '/webhook/github',
    header: 'x-hub-signature-256',
    prefix: 'sha256=',
    variable: 'GITHUB_WEBHOOK_SECRET',
    body: '{"action": "opened", "issue": {"title": "Bug", "body": null, "number": 1}}'
  }
];

const sign = (body: string, secret: string) =>
  crypto.createHmac('sha256', secret).update(body).digest('hex');

describe.each(senders)('$path', ({ path, header, prefix, variable, body }) => {
  const values = vi.fn();

  const send = async (signature?: string, content = body) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (signature !== undefined) headers[header] = signature;
    const request = new Request(`http://localhost${path}`, {
      method: 'POST',
      headers,
      body: content
    });
    return (await app.handle(request)).status;
  };

  beforeEach(() => {
    vi.stubEnv(variable, 'shared-test-value');
    values.mockReset();
    values.mockImplementation(() =>
      Object.assign(Promise.resolve(), { returning: async () => [{ id: 'i1' }] })
    );
    asMock(db.insert).mockReturnValue({ values });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('accepts a request signed over the exact body', async () => {
    expect(await send(prefix + sign(body, 'shared-test-value'))).toBe(200);
    expect(values).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['no signature', undefined],
    ['an empty signature', ''],
    ['a short signature', `${prefix}abc`],
    ['a signature made with another secret', prefix + sign(body, 'other')],
    ['a signature of another body', prefix + sign(`${body} `, 'shared-test-value')]
  ])('refuses %s', async (_label, signature) => {
    expect(await send(signature)).toBe(401);
    expect(values).not.toHaveBeenCalled();
  });

  it.each(['', undefined])('refuses every request while the secret is %j', async (secret) => {
    vi.stubEnv(variable, secret);

    expect(await send()).toBe(401);
    expect(await send(prefix + sign(body, ''))).toBe(401);
    expect(values).not.toHaveBeenCalled();
  });

  it.each(['{', 'null', '{"message": {}, "issue": {}}'])(
    'answers 400 to the signed but unusable body %s',
    async (content) => {
      expect(await send(prefix + sign(content, 'shared-test-value'), content)).toBe(400);
      expect(values).not.toHaveBeenCalled();
    }
  );
});
