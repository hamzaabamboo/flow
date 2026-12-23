import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest';
import { asc } from 'drizzle-orm';
import { Elysia } from 'elysia';
import { reminders } from '../../../../drizzle/schema';

const { db } = vi.hoisted(() => ({
  db: {
    select: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    query: { reminders: { findFirst: vi.fn() } }
  }
}));

vi.mock('../../db', () => ({ db }));

vi.mock('../../auth/withAuth', () => ({
  withAuth: () => (app: Elysia) => app.derive(() => ({ db, user: { id: 'user-1' } }))
}));

import { remindersRoutes } from '../reminders';

const chain = (result: unknown) => {
  const builder: Record<string, Mock> = {};
  for (const method of ['from', 'set']) builder[method] = vi.fn(() => builder);
  for (const method of ['orderBy']) builder[method] = vi.fn().mockResolvedValue(result);
  builder.where = vi.fn(() => Object.assign(Promise.resolve(result), builder));
  return builder;
};

describe('Reminder routes', () => {
  const app = new Elysia().use(remindersRoutes);

  beforeEach(() => vi.resetAllMocks());

  it('should list the next reminder first', async () => {
    const select = chain([{ id: 'r1' }]);
    db.select.mockReturnValue(select);

    const response = await app.handle(new Request('http://localhost/reminders'));

    expect(await response.json()).toEqual([{ id: 'r1' }]);
    expect(select.orderBy).toHaveBeenCalledWith(asc(reminders.reminderTime));
  });

  it('should cancel a reminder without letting the scheduler create it again', async () => {
    const update = chain([]);
    db.query.reminders.findFirst.mockResolvedValue({ id: 'r1', userId: 'user-1' });
    db.update.mockReturnValue(update);

    const response = await app.handle(
      new Request('http://localhost/reminders/r1', { method: 'DELETE' })
    );

    expect(response.status).toBe(200);
    expect(update.set).toHaveBeenCalledWith({ sent: true });
    expect(db.delete).not.toHaveBeenCalled();
  });
});
