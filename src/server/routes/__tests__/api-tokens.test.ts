import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { db } from '../../db';
import { asMock } from '../../../test/mocks/api';
import { apiTokensRoutes } from '../api-tokens';

vi.mock('../../db', () => ({
  db: { select: vi.fn(), insert: vi.fn(), update: vi.fn(), delete: vi.fn() }
}));

const user = { id: 'u1', email: 'owner@example.com', name: 'Owner' };
const tokenId = '6f1c1f5e-0d6b-4a52-9f0e-2f5c5b1f7a10';

const selecting = (rows: unknown[]) => ({
  from: () => ({ where: () => Promise.resolve(rows), orderBy: () => ({ limit: async () => rows }) })
});

const send = (method: string, path = '', body?: unknown, headers: Record<string, string> = {}) =>
  apiTokensRoutes.handle(
    new Request(`http://localhost/api-tokens${path || '/'}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined
    })
  );

describe('API tokens', () => {
  const where = vi.fn();

  beforeEach(() => {
    asMock(db.select).mockReset();
    asMock(db.select).mockReturnValue(selecting([user]));
    asMock(db.update).mockReturnValue({
      set: () => ({ where: () => ({ execute: async () => [] }) })
    });
    where.mockReturnValue({ returning: async () => [] });
    asMock(db.delete).mockReturnValue({ where });
  });

  it('only deletes a token that belongs to the caller', async () => {
    const response = await send('DELETE', `/${tokenId}`);
    const { sql, params } = new PgDialect().sqlToQuery(where.mock.calls[0][0] as SQL);

    expect(response.status).toBe(404);
    expect(sql).toContain('"api_tokens"."user_id" = ');
    expect(params).toEqual([tokenId, user.id]);
  });

  it('does not let an API token create or revoke tokens', async () => {
    const asApiToken = () =>
      asMock(db.select)
        .mockReturnValueOnce(selecting([{ id: 't1', userId: user.id, expiresAt: null }]))
        .mockReturnValueOnce(selecting([user]));
    const headers = { Authorization: 'Bearer raw' };

    asApiToken();
    expect((await send('POST', '', { name: 'copy' }, headers)).status).toBe(403);
    asApiToken();
    expect((await send('DELETE', `/${tokenId}`, undefined, headers)).status).toBe(403);
    expect(db.insert).not.toHaveBeenCalled();
    expect(db.delete).not.toHaveBeenCalled();
  });

  it.each(['nonsense', '2020-01-01'])('refuses the expiry date %s', async (expiresAt) => {
    expect((await send('POST', '', { name: 'temporary', expiresAt })).status).toBe(400);
    expect(db.insert).not.toHaveBeenCalled();
  });
});
