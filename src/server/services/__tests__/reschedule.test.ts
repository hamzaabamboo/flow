import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { taskCompletions, taskRecurrenceExceptions, tasks } from '../../../../drizzle/schema';
import type { Database } from '../../db';

const { syncReminders, announceTaskChange, touchTask } = vi.hoisted(() => ({
  syncReminders: vi.fn(),
  announceTaskChange: vi.fn(),
  touchTask: vi.fn()
}));

vi.mock('../reminder-sync', () => ({
  ReminderSyncService: class {
    syncReminders = syncReminders;
  }
}));
vi.mock('../../utils/task-activity', () => ({ announceTaskChange, touchTask }));
vi.mock('../../utils/ical-parser', () => ({}));

import { rescheduleItems } from '../reschedule';

const weekly = {
  id: 'trash',
  userId: 'user-1',
  title: 'Trash',
  columnId: 'c1',
  dueDate: new Date('2026-12-07T08:00:00+09:00'),
  recurringPattern: 'weekly',
  recurringEndDate: null,
  reminderMinutesBefore: null
};

const createDb = (rows: Map<unknown, unknown[]>) => {
  const taskUpdates: Record<string, unknown>[] = [];
  const exceptions: Record<string, unknown>[] = [];
  const db = {
    select: () => {
      let found: unknown[] = [];
      const builder = {
        from: (table: unknown) => {
          found = rows.get(table) ?? [];
          return builder;
        },
        where: () => builder,
        // oxlint-disable-next-line unicorn/no-thenable
        then: (resolve: (value: unknown[]) => void) => Promise.resolve(found).then(resolve)
      };
      return builder;
    },
    update: () => ({
      set: (values: Record<string, unknown>) => {
        taskUpdates.push(values);
        return { where: () => Promise.resolve() };
      }
    }),
    insert: () => ({
      values: (values: Record<string, unknown>) => {
        exceptions.push(values);
        return { onConflictDoUpdate: () => Promise.resolve() };
      }
    })
  };
  return { db: db as unknown as Database, taskUpdates, exceptions };
};

const saved = (exceptions: Record<string, unknown>[]) =>
  exceptions
    .map(({ instanceDate, kind, movedTo }) => ({
      instanceDate,
      kind,
      movedTo: movedTo ? (movedTo as Date).toISOString() : null
    }))
    .toSorted((a, b) => String(a.instanceDate).localeCompare(String(b.instanceDate)));

describe('rescheduleItems', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-24T10:00:00+09:00'), toFake: ['Date'] });
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('changes the due date of a one-off task', async () => {
    const task = { ...weekly, recurringPattern: null };
    const { db, taskUpdates, exceptions } = createDb(new Map([[tasks, [task]]]));
    const dueDate = '2026-12-25T01:00:00.000Z';

    expect(await rescheduleItems(db, 'user-1', [{ taskId: 'trash', dueDate }], true)).toBe(1);
    expect(taskUpdates).toMatchObject([{ dueDate: new Date(dueDate) }]);
    expect(exceptions).toEqual([]);
    expect(syncReminders).toHaveBeenCalledWith(
      expect.objectContaining({ taskId: 'trash', dueDate: new Date(dueDate) })
    );
    expect(announceTaskChange).toHaveBeenCalledWith('user-1', 'trash', 'updated', 'c1');
  });

  it('moves one instance and leaves the series alone', async () => {
    const { db, taskUpdates, exceptions } = createDb(new Map([[tasks, [weekly]]]));
    const dueDate = '2026-12-24T14:59:59.000Z';

    await rescheduleItems(
      db,
      'user-1',
      [{ taskId: 'trash', instanceDate: '2026-12-21', dueDate }],
      false
    );
    expect(taskUpdates).toEqual([]);
    expect(touchTask).toHaveBeenCalledWith(db, 'trash');
    expect(saved(exceptions)).toEqual([
      { instanceDate: '2026-12-21', kind: 'move', movedTo: dueDate }
    ]);
  });

  it('carries the latest missed instance over and clears the older ones', async () => {
    const { db, exceptions } = createDb(
      new Map<unknown, unknown[]>([
        [tasks, [weekly]],
        [taskCompletions, [{ taskId: 'trash', completedDate: '2026-12-07' }]]
      ])
    );
    const dueDate = '2026-12-24T14:59:59.000Z';

    await rescheduleItems(
      db,
      'user-1',
      [{ taskId: 'trash', instanceDate: '2026-12-21', dueDate }],
      true
    );
    expect(saved(exceptions)).toEqual([
      { instanceDate: '2026-12-14', kind: 'skip', movedTo: null },
      { instanceDate: '2026-12-21', kind: 'move', movedTo: dueDate }
    ]);
  });

  it('does not duplicate a series that is already due on the target day', async () => {
    const { db, exceptions } = createDb(new Map([[tasks, [weekly]]]));

    await rescheduleItems(
      db,
      'user-1',
      [{ taskId: 'trash', instanceDate: '2026-12-21', dueDate: '2026-12-28T14:59:59.000Z' }],
      true
    );
    expect(saved(exceptions).map(({ kind }) => kind)).toEqual(['skip', 'skip', 'skip']);
  });

  it('joins the open date of the target day and keeps older missed dates', async () => {
    const { db, exceptions } = createDb(new Map([[tasks, [weekly]]]));
    const item = {
      taskId: 'trash',
      instanceDate: '2026-12-21',
      dueDate: '2026-12-28T14:59:59.000Z'
    };
    await rescheduleItems(db, 'user-1', [item], false, true);
    expect(saved(exceptions)).toEqual([
      { instanceDate: '2026-12-21', kind: 'skip', movedTo: null }
    ]);
  });

  it('moves onto a day whose own date is already done', async () => {
    const { db, exceptions } = createDb(
      new Map<unknown, unknown[]>([
        [tasks, [weekly]],
        [taskCompletions, [{ taskId: 'trash', completedDate: '2026-12-28' }]]
      ])
    );
    const dueDate = '2026-12-28T14:59:59.000Z';
    const item = { taskId: 'trash', instanceDate: '2026-12-21', dueDate };
    await rescheduleItems(db, 'user-1', [item], true);
    expect(saved(exceptions)).toContainEqual({
      instanceDate: '2026-12-21',
      kind: 'move',
      movedTo: dueDate
    });
  });

  it('carries an instance again after it was moved once', async () => {
    const { db, exceptions } = createDb(
      new Map<unknown, unknown[]>([
        [tasks, [weekly]],
        [
          taskRecurrenceExceptions,
          [
            { taskId: 'trash', instanceDate: '2026-12-14', kind: 'skip' },
            { taskId: 'trash', instanceDate: '2026-12-07', kind: 'skip' },
            {
              taskId: 'trash',
              instanceDate: '2026-12-21',
              kind: 'move',
              movedTo: new Date('2026-12-23T14:59:59Z')
            }
          ]
        ]
      ])
    );
    const dueDate = '2026-12-24T14:59:59.000Z';

    await rescheduleItems(
      db,
      'user-1',
      [{ taskId: 'trash', instanceDate: '2026-12-21', dueDate }],
      true
    );
    expect(saved(exceptions)).toEqual([
      { instanceDate: '2026-12-21', kind: 'move', movedTo: dueDate }
    ]);
  });

  it('ignores tasks that do not belong to the user', async () => {
    const { db } = createDb(new Map());
    expect(
      await rescheduleItems(db, 'user-2', [{ taskId: 'trash', dueDate: '2026-12-24' }], false)
    ).toBe(0);
    expect(syncReminders).not.toHaveBeenCalled();
  });
});
