import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Elysia } from 'elysia';

const { db } = vi.hoisted(() => ({ db: { select: vi.fn() } }));

vi.mock('../../db', () => ({ db }));

vi.mock('../../auth/withAuth', () => ({
  withAuth: () => (app: Elysia) => app.derive(() => ({ db, user: { id: 'user-1' } }))
}));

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

const taskDue = (id: string, dueDate: string | null, columnName = 'To Do') => ({
  task: { id, dueDate: dueDate && new Date(dueDate) },
  columnName
});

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
          taskDue('today', '2026-12-24T09:00:00Z'),
          taskDue('overdue', '2026-12-20T00:00:00Z'),
          taskDue('tomorrow', '2026-12-24T15:30:00Z'),
          taskDue('someday', null),
          taskDue('finished', '2026-12-24T01:00:00Z', 'Done')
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

    const response = await new Elysia()
      .use(statsRoutes)
      .handle(new Request('http://localhost/stats/badges?space=work'));

    expect(await response.json()).toEqual({ inbox: 1, agenda: 3, tasks: 4 });
  });
});
