import { describe, it, expect } from 'vitest';
import { expandRecurringTasks } from '../recurring';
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
      recurringEndDate: new Date('2025-01-02T23:59:59Z').toISOString()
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
});
