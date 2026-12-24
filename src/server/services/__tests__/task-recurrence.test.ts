import { describe, it, expect } from 'vitest';
import type { Database } from '../../db';
import { withNextOccurrence } from '../task-recurrence';

const NOW = new Date('2026-12-24T09:00:00Z');

const dbReturning = (...results: unknown[][]) =>
  ({
    select: () => ({ from: () => ({ where: () => Promise.resolve(results.shift() ?? []) }) })
  }) as unknown as Database;

const weekly = {
  id: 'weekly',
  dueDate: new Date('2026-01-01T03:00:00Z'),
  createdAt: new Date('2026-01-01T00:00:00Z'),
  recurringPattern: 'weekly',
  recurringEndDate: null
};

describe('withNextOccurrence', () => {
  it('should use the next open date instead of the series start', async () => {
    const [task] = await withNextOccurrence(dbReturning([], []), [weekly], NOW);

    expect(task).toMatchObject({
      dueDate: weekly.dueDate,
      nextDueDate: new Date('2026-12-24T03:00:00Z'),
      instanceDate: '2026-12-24'
    });
  });

  it('should move on once the current date is completed', async () => {
    const completions = [{ taskId: 'weekly', completedDate: '2026-12-24' }];
    const [task] = await withNextOccurrence(dbReturning(completions, []), [weekly], NOW);

    expect(task).toMatchObject({ instanceDate: '2026-12-31' });
  });

  it('should have no next date after the series ends', async () => {
    const ended = { ...weekly, recurringEndDate: new Date('2026-06-30T14:59:59Z') };
    const [task] = await withNextOccurrence(dbReturning([], []), [ended], NOW);

    expect(task).toMatchObject({ nextDueDate: null });
  });

  it('should leave one-off tasks untouched', async () => {
    const task = { ...weekly, recurringPattern: null };
    expect(await withNextOccurrence(dbReturning(), [task], NOW)).toEqual([task]);
  });
});
