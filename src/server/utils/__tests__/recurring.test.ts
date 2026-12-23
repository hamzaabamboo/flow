import { describe, it, expect } from 'vitest';
import { expandRecurringTasks, resolveRecurringInstances, buildExceptionsMap } from '../recurring';
import type { Task } from '../../../shared/types/board';

describe('expandRecurringTasks', () => {
  const baseTask: Task = {
    id: 't1',
    title: 'Recurring Task',
    description: '',
    columnId: 'c1',
    space: 'work',
    priority: 'medium',
    createdAt: new Date('2025-01-01T10:00:00Z').toISOString(),
    updatedAt: new Date('2025-01-01T10:00:00Z').toISOString(),
    columnName: 'To Do',
    labels: [],
    subtasks: []
  };

  it('should expand daily tasks', () => {
    const task: Task = {
      ...baseTask,
      dueDate: new Date('2025-01-01T10:00:00Z').toISOString(), // Wednesday
      recurringPattern: 'daily'
    };

    // View range: Jan 1 to Jan 3
    const start = new Date('2025-01-01T00:00:00Z');
    const end = new Date('2025-01-03T23:59:59Z');

    const events = expandRecurringTasks([task], start, end, new Map());

    expect(events.length).toBe(3);
    const dates = events.map((e) => e.instanceDate);
    expect(dates).toContain('2025-01-01');
    expect(dates).toContain('2025-01-02');
    expect(dates).toContain('2025-01-03');
  });

  it('should expand weekly tasks', () => {
    const task: Task = {
      ...baseTask,
      dueDate: new Date('2025-01-01T10:00:00Z').toISOString(), // Wednesday
      recurringPattern: 'weekly'
    };

    // View range: Jan 1 (Wed) to Jan 15 (Wed)
    const start = new Date('2025-01-01T00:00:00Z');
    const end = new Date('2025-01-15T23:59:59Z');

    const events = expandRecurringTasks([task], start, end, new Map());

    // Should match Jan 1, Jan 8, Jan 15
    expect(events.length).toBe(3);
    const dates = events.map((e) => e.instanceDate);
    expect(dates).toContain('2025-01-01');
    expect(dates).toContain('2025-01-08');
    expect(dates).toContain('2025-01-15');
  });

  it('should expand biweekly tasks', () => {
    const task: Task = {
      ...baseTask,
      dueDate: new Date('2025-01-01T10:00:00Z').toISOString(), // Wednesday
      recurringPattern: 'biweekly'
    };

    // Jan 1 (Wed), Jan 8 (skip), Jan 15 (Wed), Jan 22 (skip), Jan 29 (Wed)
    const start = new Date('2025-01-01T00:00:00Z');
    const end = new Date('2025-01-31T23:59:59Z');

    const events = expandRecurringTasks([task], start, end, new Map());

    expect(events.length).toBe(3);
    const dates = events.map((e) => e.instanceDate);
    expect(dates).toContain('2025-01-01');
    expect(dates).toContain('2025-01-15');
    expect(dates).toContain('2025-01-29');
  });

  it('should expand monthly tasks', () => {
    const task: Task = {
      ...baseTask,
      dueDate: new Date('2025-01-15T10:00:00Z').toISOString(),
      recurringPattern: 'monthly'
    };

    // Jan to March
    const start = new Date('2025-01-01T00:00:00Z');
    const end = new Date('2025-03-31T23:59:59Z');

    const events = expandRecurringTasks([task], start, end, new Map());
    expect(events.length).toBe(3);
    const dates = events.map((e) => e.instanceDate);
    expect(dates).toContain('2025-01-15');
    expect(dates).toContain('2025-02-15');
    expect(dates).toContain('2025-03-15');
  });

  it('should expand end_of_month tasks', () => {
    const task: Task = {
      ...baseTask,
      dueDate: new Date('2025-01-31T10:00:00Z').toISOString(),
      recurringPattern: 'end_of_month'
    };

    const start = new Date('2025-01-01T00:00:00Z');
    const end = new Date('2025-02-28T23:59:59Z'); // Feb 2025 is 28 days

    const events = expandRecurringTasks([task], start, end, new Map());

    expect(events.length).toBe(2);
    const dates = events.map((e) => e.instanceDate);
    expect(dates).toContain('2025-01-31');
    expect(dates).toContain('2025-02-28');
  });

  it('should handle tasks without dueDate using createdAt', () => {
    const task: Task = {
      ...baseTask,
      dueDate: undefined,
      createdAt: new Date('2025-01-05T10:00:00Z').toISOString(),
      recurringPattern: 'daily'
    };

    const start = new Date('2025-01-01T00:00:00Z');
    const end = new Date('2025-01-07T23:59:59Z');

    const events = expandRecurringTasks([task], start, end, new Map());
    // Should start from Jan 5
    expect(events.length).toBe(3); // 5, 6, 7
    expect(events.map((e) => e.instanceDate)).toEqual(['2025-01-05', '2025-01-06', '2025-01-07']);
  });

  it('should respect recurringEndDate', () => {
    const task: Task = {
      ...baseTask,
      dueDate: new Date('2025-01-01T10:00:00Z').toISOString(),
      recurringPattern: 'daily',
      recurringEndDate: new Date('2025-01-02T14:59:59Z').toISOString()
    };

    const start = new Date('2025-01-01T00:00:00Z');
    const end = new Date('2025-01-05T23:59:59Z');

    const events = expandRecurringTasks([task], start, end, new Map());
    expect(events.length).toBe(2); // Jan 1, Jan 2 only
  });

  it('should skip tasks outside range', () => {
    const task: Task = {
      ...baseTask,
      dueDate: new Date('2025-01-10T10:00:00Z').toISOString(),
      recurringPattern: undefined
    };

    const start = new Date('2025-01-01T00:00:00Z');
    const end = new Date('2025-01-05T23:59:59Z');

    const events = expandRecurringTasks([task], start, end, new Map());
    expect(events.length).toBe(0);
  });

  it('should not leak previous JST-day recurring instances into the current window', () => {
    const task: Task = {
      ...baseTask,
      id: 'jst-daily',
      dueDate: new Date('2025-01-01T04:00:00Z').toISOString(),
      recurringPattern: 'daily'
    };

    const start = new Date('2026-03-09T15:00:00Z');
    const end = new Date('2026-03-10T14:59:59Z');

    const events = expandRecurringTasks([task], start, end, new Map());

    expect(events.map((event) => event.instanceDate)).toEqual(['2026-03-10']);
  });

  it('should derive recurring instance completionState from instance completion, not parent column', () => {
    const task: Task = {
      ...baseTask,
      id: 'done-recurring',
      dueDate: new Date('2025-01-01T10:00:00Z').toISOString(),
      recurringPattern: 'daily',
      columnName: 'Done',
      completed: true,
      completionState: 'completed'
    };

    const start = new Date('2025-01-02T00:00:00Z');
    const end = new Date('2025-01-02T23:59:59Z');

    const events = expandRecurringTasks([task], start, end, new Map());

    expect(events).toHaveLength(1);
    expect(events[0].completed).toBe(false);
    expect(events[0].completionState).toBe('active');
  });

  it('should key instanceDate in JST and stop weekly series after recurringEndDate', () => {
    const task: Task = {
      ...baseTask,
      id: 'pure-raji',
      dueDate: new Date('2026-03-01T16:00:00Z').toISOString(),
      recurringPattern: 'weekly',
      recurringEndDate: new Date('2026-12-22T14:59:59Z').toISOString()
    };

    const start = new Date('2026-12-14T15:00:00Z');
    const end = new Date('2027-01-25T14:59:59Z');

    const events = expandRecurringTasks([task], start, end, new Map());

    expect(events.map((event) => event.instanceDate)).toEqual(['2026-12-21']);
  });

  describe('JST calendar days', () => {
    const keysFor = (
      dueDate: string,
      recurringPattern: string,
      start: string,
      end: string,
      overrides: Partial<Task> = {}
    ) =>
      expandRecurringTasks(
        [{ ...baseTask, dueDate, recurringPattern, ...overrides }],
        new Date(start),
        new Date(end),
        new Map()
      ).map((event) => event.instanceDate);

    it('keeps a monthly series on the 31st and clamps it in shorter months', () => {
      expect(
        keysFor('2026-10-31T01:00:00Z', 'monthly', '2026-10-01T00:00:00Z', '2027-03-31T14:59:59Z')
      ).toEqual([
        '2026-10-31',
        '2026-11-30',
        '2026-12-31',
        '2027-01-31',
        '2027-02-28',
        '2027-03-31'
      ]);
    });

    it('keeps a date-only monthly task on the 1st', () => {
      expect(
        keysFor('2026-09-30T15:00:00Z', 'monthly', '2026-09-01T00:00:00Z', '2027-01-31T14:59:59Z')
      ).toEqual(['2026-10-01', '2026-11-01', '2026-12-01', '2027-01-01']);
    });

    it('keeps a date-only end_of_month task on the last day', () => {
      expect(
        keysFor(
          '2026-12-30T15:00:00Z',
          'end_of_month',
          '2026-12-01T00:00:00Z',
          '2027-02-28T14:59:59Z'
        )
      ).toEqual(['2026-12-31', '2027-01-31', '2027-02-28']);
    });

    it('repeats yearly tasks and clamps 29 February', () => {
      expect(
        keysFor('2025-12-24T00:00:00Z', 'yearly', '2026-12-23T15:00:00Z', '2026-12-24T14:59:59Z')
      ).toEqual(['2026-12-24']);
      expect(
        keysFor('2024-02-29T03:00:00Z', 'yearly', '2025-02-01T00:00:00Z', '2025-03-31T00:00:00Z')
      ).toEqual(['2025-02-28']);
    });

    it('includes the end date itself when the task is later than the stored end time', () => {
      expect(
        keysFor('2027-03-29T09:00:00Z', 'daily', '2027-03-28T15:00:00Z', '2027-04-02T14:59:59Z', {
          recurringEndDate: '2027-03-31T00:00:00.000Z'
        })
      ).toEqual(['2027-03-29', '2027-03-30', '2027-03-31']);
    });

    it('does not shift a biweekly series when the due time has seconds', () => {
      expect(
        keysFor('2026-12-01T01:00:30Z', 'biweekly', '2026-11-30T15:00:00Z', '2026-12-31T14:59:59Z')
      ).toEqual(['2026-12-01', '2026-12-15', '2026-12-29']);
    });

    it.each(['constructor', '__proto__', 'tostring'])(
      'does not hang on the pattern %s',
      (pattern) => {
        const task: Task = {
          ...baseTask,
          dueDate: '2026-12-24T01:00:00Z',
          recurringPattern: pattern
        };
        const range = [new Date('2026-12-01T00:00:00Z'), new Date('2027-01-31T00:00:00Z')] as const;
        expect(expandRecurringTasks([task], ...range, new Map())).toHaveLength(1);
      }
    );

    it('treats an unknown pattern as one instance that can be completed', () => {
      const events = expandRecurringTasks(
        [
          {
            ...baseTask,
            dueDate: '2026-12-24T01:00:00Z',
            recurringPattern: 'custom:0 9 * * *'
          }
        ],
        new Date('2026-12-23T15:00:00Z'),
        new Date('2026-12-24T14:59:59Z'),
        new Map([['t1', new Set(['2026-12-24'])]])
      );
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ instanceDate: '2026-12-24', completed: true });
    });

    it('drops a moved instance that the split handed to the new series', () => {
      const events = resolveRecurringInstances({
        tasks: [
          {
            ...baseTask,
            dueDate: '2026-12-07T01:00:00Z',
            recurringPattern: 'weekly',
            recurringEndDate: '2027-01-03T14:59:59Z'
          }
        ],
        windowStart: new Date('2027-01-03T15:00:00Z'),
        windowEnd: new Date('2027-01-09T14:59:59Z'),
        completionMap: new Map(),
        exceptionsMap: buildExceptionsMap([
          {
            taskId: 't1',
            instanceDate: '2027-01-04',
            kind: 'move',
            movedTo: '2027-01-05T01:00:00Z'
          }
        ])
      });
      expect(events).toEqual([]);
    });
  });

  describe('resolveRecurringInstances radio fixtures', () => {
    const pureRaji: Task = {
      ...baseTask,
      id: '032def85-bdcf-441a-b19f-fc5225bade55',
      title: 'Pure Raji',
      space: 'personal',
      dueDate: new Date('2026-03-01T16:00:00Z').toISOString(),
      recurringPattern: 'weekly',
      recurringEndDate: new Date('2026-12-22T14:59:59Z').toISOString(),
      columnName: 'Done',
      labels: ['ended']
    };

    const tteshiteru: Task = {
      ...baseTask,
      id: 'tteshiteru',
      title: 'Listen + archive tteshiteru radio',
      space: 'personal',
      dueDate: new Date('2026-12-01T09:00:00Z').toISOString(), // Tue 18:00 JST
      recurringPattern: 'weekly'
    };

    const sasakokoOld: Task = {
      ...baseTask,
      id: 'sasakoko-old',
      title: 'ささここ',
      space: 'personal',
      dueDate: new Date('2026-12-08T09:00:00Z').toISOString(), // Tue 18:00 JST
      recurringPattern: 'biweekly',
      recurringEndDate: new Date('2027-01-04T14:59:59Z').toISOString() // split effective 2027-01-05
    };

    const sasakokoNew: Task = {
      ...baseTask,
      id: 'sasakoko-new',
      parentTaskId: 'sasakoko-old',
      title: 'ささここ',
      space: 'personal',
      dueDate: new Date('2027-01-07T09:00:00Z').toISOString(), // Thu 18:00 JST
      recurringPattern: 'biweekly'
    };

    const fukumimi: Task = {
      ...baseTask,
      id: 'fukumimi',
      title: 'ふくみみラジオ',
      space: 'personal',
      dueDate: new Date('2026-12-09T09:00:00Z').toISOString(), // Wed 18:00 JST
      recurringPattern: 'biweekly'
    };

    it('excludes ended Pure Raji from future agenda and overdue', () => {
      const future = resolveRecurringInstances({
        tasks: [pureRaji],
        windowStart: new Date('2026-12-22T15:00:00Z'),
        windowEnd: new Date('2027-01-22T14:59:59Z'),
        completionMap: new Map(),
        mode: 'agenda'
      });
      const overdue = resolveRecurringInstances({
        tasks: [pureRaji],
        windowStart: new Date('2026-11-22T15:00:00Z'),
        windowEnd: new Date('2026-12-22T15:00:00Z'),
        completionMap: new Map(),
        mode: 'overdue',
        referenceNow: new Date('2026-12-22T02:00:00Z')
      });

      expect(future).toHaveLength(0);
      expect(overdue).toHaveLength(0);
    });

    it('moves one tteshiteru instance without duplicating old slot and suppresses both when completed', () => {
      const exceptionsMap = buildExceptionsMap([
        {
          taskId: 'tteshiteru',
          instanceDate: '2026-12-29',
          kind: 'move',
          movedTo: new Date('2026-12-31T09:00:00Z'), // Thu 18:00 JST
          note: 'Special Thursday broadcast'
        }
      ]);

      const active = resolveRecurringInstances({
        tasks: [tteshiteru],
        windowStart: new Date('2026-12-22T00:00:00Z'),
        windowEnd: new Date('2027-01-06T14:59:59Z'),
        completionMap: new Map(),
        exceptionsMap,
        mode: 'agenda'
      });

      expect(active.map((e) => e.instanceDate)).toEqual(['2026-12-22', '2026-12-29', '2027-01-05']);
      const moved = active.find((e) => e.instanceDate === '2026-12-29')!;
      expect(new Date(moved.dueDate!).toISOString()).toBe('2026-12-31T09:00:00.000Z');
      expect(moved.movedFrom).toBe('2026-12-29');
      expect(moved.exceptionKind).toBe('move');

      const completed = resolveRecurringInstances({
        tasks: [tteshiteru],
        windowStart: new Date('2026-12-22T00:00:00Z'),
        windowEnd: new Date('2027-01-06T14:59:59Z'),
        completionMap: new Map([['tteshiteru', new Set(['2026-12-29'])]]),
        exceptionsMap,
        mode: 'agenda'
      });
      const movedDone = completed.find((e) => e.instanceDate === '2026-12-29')!;
      expect(movedDone.completed).toBe(true);
      expect(movedDone.completionState).toBe('completed');
    });

    it('pulls moved-in instance when original instanceDate is outside the window', () => {
      const exceptionsMap = buildExceptionsMap([
        {
          taskId: 'tteshiteru',
          instanceDate: '2026-12-22',
          kind: 'move',
          movedTo: new Date('2026-12-24T09:00:00Z')
        }
      ]);

      const narrowWindow = resolveRecurringInstances({
        tasks: [tteshiteru],
        windowStart: new Date('2026-12-23T15:00:00Z'),
        windowEnd: new Date('2026-12-25T14:59:59Z'),
        completionMap: new Map(),
        exceptionsMap,
        mode: 'agenda'
      });

      expect(narrowWindow).toHaveLength(1);
      expect(narrowWindow[0].instanceDate).toBe('2026-12-22');
      expect(narrowWindow[0].movedFrom).toBe('2026-12-22');
    });

    it('splits sasakoko cleanly onto a new weekday with zero overlap', () => {
      const events = resolveRecurringInstances({
        tasks: [sasakokoOld, sasakokoNew],
        windowStart: new Date('2026-12-01T00:00:00Z'),
        windowEnd: new Date('2027-01-25T14:59:59Z'),
        completionMap: new Map(),
        mode: 'agenda'
      });

      expect(events.map((e) => `${e.id}:${e.instanceDate}`)).toEqual([
        'sasakoko-old:2026-12-08',
        'sasakoko-old:2026-12-22',
        'sasakoko-new:2027-01-07',
        'sasakoko-new:2027-01-21'
      ]);
    });

    it('skips one fukumimi instance and keeps adjacent biweekly instances', () => {
      const exceptionsMap = buildExceptionsMap([
        { taskId: 'fukumimi', instanceDate: '2026-12-23', kind: 'skip', note: 'Year-end break' }
      ]);

      const agenda = resolveRecurringInstances({
        tasks: [fukumimi],
        windowStart: new Date('2026-12-01T00:00:00Z'),
        windowEnd: new Date('2027-01-25T14:59:59Z'),
        completionMap: new Map(),
        exceptionsMap,
        mode: 'agenda'
      });
      const overdue = resolveRecurringInstances({
        tasks: [fukumimi],
        windowStart: new Date('2026-12-01T00:00:00Z'),
        windowEnd: new Date('2026-12-30T00:00:00Z'),
        completionMap: new Map(),
        exceptionsMap,
        mode: 'overdue'
      });

      expect(agenda.map((e) => e.instanceDate)).toEqual(['2026-12-09', '2027-01-06', '2027-01-20']);
      expect(overdue.map((e) => e.instanceDate)).toEqual(['2026-12-09']);
    });

    it('handles early completion, overdue cap, and idempotency', () => {
      const completionMap = new Map([['tteshiteru', new Set(['2026-12-29'])]]);
      const opts = {
        tasks: [tteshiteru],
        windowStart: new Date('2026-12-01T00:00:00Z'),
        windowEnd: new Date('2026-12-31T00:00:00Z'),
        completionMap,
        mode: 'overdue' as const,
        maxOverduePerTask: 2
      };

      const run1 = resolveRecurringInstances(opts);
      const run2 = resolveRecurringInstances(opts);

      expect(run1.map((e) => e.instanceDate)).toEqual(['2026-12-22', '2026-12-15']);
      expect(run2.map((e) => e.instanceDate)).toEqual(run1.map((e) => e.instanceDate));
    });
  });
});
