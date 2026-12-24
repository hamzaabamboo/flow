import { describe, expect, it, vi } from 'vitest';
import type { Database } from '../../db';

const { fetchCompletedDates } = vi.hoisted(() => ({ fetchCompletedDates: vi.fn() }));
vi.mock('../habit-queries', () => ({ fetchCompletedDates }));

import { HabitReminderService } from '../habit-reminder-service';

const habit = (name: string) => ({
  id: name,
  userId: 'user-1',
  name,
  frequency: 'daily',
  targetDays: [],
  reminderTime: '21:00',
  active: true,
  metadata: null
});

const createDb = (habitRows: unknown[], reminderRows: unknown[]) => {
  const values = vi.fn().mockResolvedValue([]);
  const where = vi.fn().mockResolvedValueOnce(habitRows).mockResolvedValueOnce(reminderRows);
  const db = { select: () => ({ from: () => ({ where }) }), insert: () => ({ values }) };
  return { db: db as unknown as Database, values };
};

describe('HabitReminderService', () => {
  it("plans today's reminders in Japan and tells similar names apart", async () => {
    fetchCompletedDates.mockResolvedValue(new Map([['Read', new Set(['2026-12-24'])]]));
    const { db, values } = createDb(
      [habit('Run'), habit('Running'), habit('Read')],
      [{ userId: 'user-1', message: 'Habit reminder: Running\nhttps://example.com' }]
    );

    const count = await new HabitReminderService(db).createDailyReminders(
      new Date('2026-12-24T16:00:00+09:00')
    );

    expect(count).toBe(1);
    expect(values).toHaveBeenCalledWith([
      {
        userId: 'user-1',
        reminderTime: new Date('2026-12-24T21:00:00+09:00'),
        message: 'Habit reminder: Run'
      }
    ]);
  });
});
