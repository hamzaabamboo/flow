import { and, eq, gt, gte, isNull, lte, sql } from 'drizzle-orm';
import { reminders } from '../../../drizzle/schema';
import type { Database } from '../db';
import { getJstDayEnd, getJstDayStart, toJstDateKey } from '../../shared/utils/timezone';
import { logger } from '../logger';
import { isHabitDue } from '../utils/habit-stats';
import { fetchCompletedDates, type HabitRow } from './habit-queries';

type ReminderOwner = Pick<HabitRow, 'userId' | 'name'>;

const reminderTitle = (habit: ReminderOwner) => `Habit reminder: ${habit.name}`;

const upcomingForHabit = (habit: ReminderOwner) =>
  and(
    eq(reminders.userId, habit.userId),
    isNull(reminders.taskId),
    gt(reminders.reminderTime, new Date()),
    sql`split_part(${reminders.message}, chr(10), 1) = ${reminderTitle(habit)}`
  );

async function scheduleTodaysReminder(db: Database, habit: HabitRow): Promise<void> {
  const today = toJstDateKey(new Date());
  if (!habit.active || !habit.reminderTime || !isHabitDue(habit, today)) return;

  const reminderTime = new Date(`${today}T${habit.reminderTime}:00+09:00`);
  if (reminderTime <= new Date()) return;

  const completedDates = await fetchCompletedDates(db, [habit.id], today);
  if (completedDates.get(habit.id)?.has(today)) return;

  const link = habit.metadata?.link;
  await db.insert(reminders).values({
    userId: habit.userId,
    reminderTime,
    message: link ? `${reminderTitle(habit)}\n${link}` : reminderTitle(habit)
  });
}

export async function setHabitReminderSilenced(
  db: Database,
  habit: ReminderOwner,
  dateKey: string,
  silenced: boolean
): Promise<void> {
  await db
    .update(reminders)
    .set({ sent: silenced })
    .where(
      and(
        upcomingForHabit(habit),
        gte(reminders.reminderTime, getJstDayStart(dateKey)),
        lte(reminders.reminderTime, getJstDayEnd(dateKey))
      )
    );
}

export async function replaceHabitReminders(
  db: Database,
  { before, after }: { before?: HabitRow; after?: HabitRow }
): Promise<void> {
  try {
    if (before) {
      await db.delete(reminders).where(and(upcomingForHabit(before), eq(reminders.sent, false)));
    }
    if (after) await scheduleTodaysReminder(db, after);
  } catch (error) {
    logger.error(error, 'Failed to update habit reminders');
  }
}
