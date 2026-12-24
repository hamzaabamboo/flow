import { describe, expect, it } from 'vitest';
import { Elysia, t } from 'elysia';
import { handleRequestError } from '../error-handler';
import { notFound } from '../utils/errors';

const databaseError = (code: string) =>
  new Error('Failed query: select secret from tasks params: private title', {
    cause: Object.assign(new Error('database'), { code })
  });

const app = new Elysia()
  .onError(handleRequestError)
  .get('/unauthenticated', ({ set }) => {
    set.status = 401;
    throw new Error('Authentication required');
  })
  .get('/missing', () => {
    throw notFound('Task not found');
  })
  .get('/bad-id', () => {
    throw databaseError('22P02');
  })
  .get('/bad-date', () => new Date('nonsense').toISOString())
  .get('/broken', () => {
    throw databaseError('57P01');
  })
  .post('/tasks', ({ body }) => body, { body: t.Object({ title: t.String() }) });

const send = async (path: string, init?: RequestInit) => {
  const response = await app.handle(new Request(`http://localhost${path}`, init));
  return { status: response.status, body: await response.json() };
};

describe('request errors', () => {
  it.each([
    ['/unauthenticated', 401, 'Authentication required'],
    ['/missing', 404, 'Task not found'],
    ['/bad-id', 400, 'Invalid identifier or value'],
    ['/bad-date', 400, 'Invalid date'],
    ['/unknown', 404, 'Not found']
  ])('%s returns %i', async (path, status, error) => {
    expect(await send(path)).toEqual({ status, body: { error } });
  });

  it('never returns database text', async () => {
    expect(await send('/broken')).toEqual({
      status: 500,
      body: { error: 'Internal server error' }
    });
  });

  it('names the invalid field', async () => {
    const { status, body } = await send('/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    });

    expect(status).toBe(422);
    expect(body.issues[0].path).toBe('/title');
  });
});
