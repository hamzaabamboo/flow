import { and, eq, gte, isNull, lte } from 'drizzle-orm';
import { habits, reminders } from '../../../drizzle/schema';
import type { Database } from '../db';
import { logger } from '../logger';
import { getJstDayEnd, getJstDayStart, toJstDateKey } from '../../shared/utils/timezone';
import { isHabitDue } from '../utils/habit-stats';
import { fetchCompletedDates } from './habit-queries';

const firstLine = (message: string) => message.split('\n', 1)[0];

export class HabitReminderService {
  constructor(private db: Database) {}

  /**
   * Create today's missing reminders for the open habits that are due today in JST
   */
  async createDailyReminders(now: Date = new Date()): Promise<number> {
    try {
      const today = toJstDateKey(now);
      const activeHabits = await this.db.select().from(habits).where(eq(habits.active, true));
      const dueHabits = activeHabits.filter(
        (habit) =>
          habit.reminderTime &&
          isHabitDue(habit, today) &&
          new Date(`${today}T${habit.reminderTime}:00+09:00`) > now
      );
      if (!dueHabits.length) return 0;

      const completedDates = await fetchCompletedDates(
        this.db,
        dueHabits.map((habit) => habit.id),
        today
      );
      const existing = await this.db
        .select()
        .from(reminders)
        .where(
          and(
            isNull(reminders.taskId),
            gte(reminders.reminderTime, getJstDayStart(today)),
            lte(reminders.reminderTime, getJstDayEnd(today))
          )
        );
      const known = new Set(existing.map((row) => `${row.userId}|${firstLine(row.message)}`));

      const missing = dueHabits
        .filter((habit) => !completedDates.get(habit.id)?.has(today))
        .map((habit) => {
          const title = `Habit reminder: ${habit.name}`;
          const link = habit.metadata?.link;
          return {
            userId: habit.userId,
            reminderTime: new Date(`${today}T${habit.reminderTime}:00+09:00`),
            message: link ? `${title}\n${link}` : title
          };
        })
        .filter((row) => !known.has(`${row.userId}|${firstLine(row.message)}`));

      if (missing.length) await this.db.insert(reminders).values(missing);
      return missing.length;
    } catch (error) {
      logger.error(error, 'Failed to create daily habit reminders');
      throw error;
    }
  }
}
