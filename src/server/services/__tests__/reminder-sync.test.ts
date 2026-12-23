import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Database } from '../../db';
import { ReminderSyncService } from '../reminder-sync';

vi.mock('../../utils/ical-parser', () => ({}));

const task = {
  id: 't1',
  userId: 'u1',
  title: 'Dentist',
  dueDate: new Date('2026-12-26T10:00:00+09:00'),
  labels: [],
  recurringPattern: null as string | null,
  recurringEndDate: null,
  reminderMinutesBefore: null,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  column: { name: 'To Do', board: { id: 'b1', settings: {} } }
};

const createDb = (found: unknown, existing: unknown[] = []) => {
  const remove = vi.fn().mockResolvedValue(undefined);
  const insert = vi.fn().mockResolvedValue(undefined);
  const results = [existing];
  const db = {
    query: { tasks: { findFirst: async () => found, findMany: async () => found } },
    select: () => ({ from: () => ({ where: async () => results.shift() ?? [] }) }),
    delete: () => ({ where: remove }),
    insert: () => ({ values: insert })
  };
  return { db: db as unknown as Database, remove, insert };
};

const options = {
  userId: 'u1',
  taskId: 't1',
  taskTitle: 'Dentist',
  columnId: 'c1',
  dueDate: task.dueDate
};

describe('ReminderSyncService', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-24T12:00:00+09:00'), toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('creates the reminders of a new task', async () => {
    const { db, insert, remove } = createDb(task);
    await new ReminderSyncService(db).syncReminders(options);
    expect(insert.mock.calls[0][0]).toHaveLength(6);
    expect(insert.mock.calls[0][0][0]).toEqual({
      userId: 'u1',
      taskId: 't1',
      reminderTime: new Date('2026-12-25T10:00:00+09:00'),
      message: 'Task due in 1 day: Dentist'
    });
    expect(remove).not.toHaveBeenCalled();
  });

  it('replaces changed reminders and leaves a dismissed one dismissed', async () => {
    const existing = [
      {
        id: 'dismissed',
        taskId: 't1',
        reminderTime: new Date('2026-12-25T10:00:00+09:00'),
        message: 'Task due in 1 day: Dentist',
        sent: true
      },
      {
        id: 'old-title',
        taskId: 't1',
        reminderTime: new Date('2026-12-26T09:00:00+09:00'),
        message: 'Task due in 1 hour: Doctor',
        sent: false
      }
    ];
    const { db, insert, remove } = createDb(task, existing);
    await new ReminderSyncService(db).syncReminders(options);
    expect(remove).toHaveBeenCalledTimes(1);
    const messages = insert.mock.calls[0][0].map(({ message }: { message: string }) => message);
    expect(messages).toHaveLength(5);
    expect(messages).toContain('Task due in 1 hour: Dentist');
    expect(messages).not.toContain('Task due in 1 day: Dentist');
  });

  it('removes the reminders of a finished task', async () => {
    const existing = [
      {
        id: 'r1',
        taskId: 't1',
        reminderTime: new Date('2026-12-26T09:00:00+09:00'),
        message: 'Task due in 1 hour: Dentist',
        sent: false
      }
    ];
    const finished = { ...task, column: { ...task.column, name: 'Completed' } };
    const { db, insert, remove } = createDb(finished, existing);
    await new ReminderSyncService(db).syncReminders(options);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(insert).not.toHaveBeenCalled();
  });

  it('replaces the reminders an older version left on a task without a time', async () => {
    const allDay = { ...task, dueDate: new Date('2026-12-26T00:00:00+09:00') };
    const existing = [
      {
        id: 'old-midnight',
        taskId: 't1',
        reminderTime: new Date('2026-12-26T00:00:00+09:00'),
        message: 'Task due at deadline: Dentist',
        sent: false
      }
    ];
    const { db, insert, remove } = createDb([allDay], existing);
    await new ReminderSyncService(db).syncUpcomingReminders();
    expect(remove).toHaveBeenCalledTimes(1);
    expect(insert.mock.calls[0][0]).toEqual([
      expect.objectContaining({
        reminderTime: new Date('2026-12-25T09:00:00+09:00'),
        message: 'Task due tomorrow: Dentist'
      }),
      expect.objectContaining({
        reminderTime: new Date('2026-12-26T09:00:00+09:00'),
        message: 'Task due today: Dentist'
      })
    ]);
  });

  it('does not fail the saved change when the reminders cannot be planned', async () => {
    const db = {
      query: { tasks: { findFirst: () => Promise.reject(new Error('database')) } }
    } as unknown as Database;
    await expect(new ReminderSyncService(db).syncReminders(options)).resolves.toBeUndefined();
  });

  it('does nothing for a task that no longer exists', async () => {
    const { db, insert } = createDb(undefined);
    await new ReminderSyncService(db).syncReminders(options);
    expect(insert).not.toHaveBeenCalled();
  });
});
