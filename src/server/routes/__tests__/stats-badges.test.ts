import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Elysia } from 'elysia';

const { db, loadTaskEvents } = vi.hoisted(() => ({
  db: { select: vi.fn() },
  loadTaskEvents: vi.fn()
}));

vi.mock('../../db', () => ({ db }));

vi.mock('../../auth/withAuth', () => ({
  withAuth: () => (app: Elysia) => app.derive(() => ({ db, user: { id: 'user-1' } }))
}));

vi.mock('../../services/agenda-events', () => ({ loadTaskEvents }));

import { statsRoutes } from '../stats';

const rows = (result: unknown[]) => {
  const query = Object.assign(Promise.resolve(result), {
    from: () => query,
    leftJoin: () => query,
    where: () => query,
    orderBy: () => query
  });
  return query;
};

const inColumn = (id: string, columnName = 'To Do') => ({ task: { id }, columnName });

describe('GET /stats/badges', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-23T23:00:00Z'), toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("should count today's tasks and open habits by the calendar day in Japan", async () => {
    db.select
      .mockReturnValueOnce(rows([{ id: 'i1' }]))
      .mockReturnValueOnce(
        rows([
          inColumn('today'),
          inColumn('overdue'),
          inColumn('weekly'),
          inColumn('someday'),
          inColumn('finished', 'Done')
        ])
      )
      .mockReturnValueOnce(
        rows([
          { id: 'h1', frequency: 'daily', targetDays: [] },
          { id: 'h2', frequency: 'daily', targetDays: [] },
          { id: 'h3', frequency: 'weekly', targetDays: [3] }
        ])
      )
      .mockReturnValueOnce(rows([{ habitId: 'h1', date: new Date('2026-12-24T00:00:00Z') }]));

    loadTaskEvents.mockResolvedValue([
      { id: 'today', completed: false },
      { id: 'overdue', completed: false },
      { id: 'weekly', completed: true },
      { id: 'declined', completed: false, labels: ['status:not_going'] }
    ]);

    const response = await new Elysia()
      .use(statsRoutes)
      .handle(new Request('http://localhost/stats/badges?space=work'));

    expect(await response.json()).toEqual({ inbox: 1, agenda: 3, tasks: 4 });
    expect(loadTaskEvents).toHaveBeenCalledWith(db, {
      userId: 'user-1',
      space: 'work',
      start: new Date('2026-12-24T00:00:00+09:00'),
      end: new Date('2026-12-24T23:59:59+09:00'),
      includeOverdue: true
    });
  });
});
