import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest';
import { asc } from 'drizzle-orm';
import { Elysia } from 'elysia';
import { reminders } from '../../../../drizzle/schema';

const { db } = vi.hoisted(() => ({
  db: {
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    query: { reminders: { findFirst: vi.fn() } }
  }
}));

vi.mock('../../db', () => ({ db }));

vi.mock('../../auth/withAuth', () => ({
  withAuth: () => (app: Elysia) => app.derive(() => ({ db, user: { id: 'user-1' } }))
}));

vi.mock('../../utils/ownership', () => ({ verifyTaskOwnership: vi.fn() }));

import { remindersRoutes } from '../reminders';
import { verifyTaskOwnership } from '../../utils/ownership';

const chain = (result: unknown) => {
  const builder: Record<string, Mock> = {};
  for (const method of ['from', 'set']) builder[method] = vi.fn(() => builder);
  for (const method of ['orderBy', 'returning'])
    builder[method] = vi.fn().mockResolvedValue(result);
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

  const send = (method: string, path: string, body: unknown) =>
    app.handle(
      new Request(`http://localhost${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
    );

  it('should refuse a reminder for a task of another user', async () => {
    vi.mocked(verifyTaskOwnership).mockResolvedValue(false);

    const response = await send('POST', '/reminders', {
      taskId: 'theirs',
      reminderTime: '2026-12-31T00:00:00Z',
      message: 'Peek'
    });

    expect(response.status).toBe(404);
    expect(db.insert).not.toHaveBeenCalled();
  });

  it('should fire again after it is moved, but not after a new text', async () => {
    const update = chain([{ id: 'r1' }]);
    db.query.reminders.findFirst.mockResolvedValue({ id: 'r1', userId: 'user-1', sent: true });
    db.update.mockReturnValue(update);

    await send('PATCH', '/reminders/r1', { reminderTime: '2026-12-31T00:00:00Z' });
    await send('PATCH', '/reminders/r1', { message: 'New text' });

    expect(update.set.mock.calls[0][0]).toMatchObject({
      reminderTime: new Date('2026-12-31T00:00:00Z'),
      sent: false
    });
    expect(update.set.mock.calls[1][0]).not.toHaveProperty('sent');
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
