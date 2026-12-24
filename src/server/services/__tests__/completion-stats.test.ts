import { describe, it, expect } from 'vitest';
import type { Database } from '../../db';
import { loadCompletionsByDay } from '../completion-stats';

const rows = (result: unknown[]) => {
  const query = Object.assign(Promise.resolve(result), {
    from: () => query,
    innerJoin: () => query,
    where: () => query
  });
  return query;
};

const databaseWith = (...results: unknown[][]) =>
  ({ select: () => rows(results.shift() ?? []) }) as unknown as Database;

describe('loadCompletionsByDay', () => {
  it('should group finished tasks and repeats by the day in Japan', async () => {
    const db = databaseWith(
      [
        {
          id: 't1',
          title: 'Late',
          priority: 'high',
          completedAt: new Date('2026-12-23T16:00:00Z')
        },
        { id: 't2', title: 'Early', priority: null, completedAt: new Date('2026-12-23T14:59:00Z') }
      ],
      [
        {
          id: 'r1',
          title: 'Water plants',
          priority: 'low',
          completedAt: new Date('2026-12-24T01:00:00Z')
        }
      ]
    );

    const days = await loadCompletionsByDay(db, {
      userId: 'user-1',
      space: 'all',
      startDate: '2026-12-23',
      endDate: '2026-12-24'
    });

    expect(days.map(({ date, count }) => ({ date, count }))).toEqual([
      { date: '2026-12-23', count: 1 },
      { date: '2026-12-24', count: 2 }
    ]);
    expect(days[1].tasks.map(({ priority }) => priority)).toEqual(['high', 'low']);
  });
});
