import { and, eq, inArray, lte, sql } from 'drizzle-orm';
import { habitLogs, habits } from '../../../drizzle/schema';
import type { Database } from '../db';
import { dateKeyToLogDate, isHabitDue, logDateToDateKey } from '../utils/habit-stats';

export type HabitRow = typeof habits.$inferSelect;

interface HabitFilter {
  userId: string;
  space: string;
  activeOnly: boolean;
}

export async function listHabits(
  db: Database,
  { userId, space, activeOnly }: HabitFilter
): Promise<HabitRow[]> {
  const conditions = [
    eq(habits.userId, userId),
    sql`${habits.metadata}->'customFields'->>'deletedAt' IS NULL`
  ];
  if (space !== 'all') conditions.push(eq(habits.space, space));
  if (activeOnly) conditions.push(eq(habits.active, true));

  return db
    .select()
    .from(habits)
    .where(and(...conditions))
    .orderBy(habits.name);
}

export async function fetchCompletedDates(db: Database, habitIds: string[], until: string) {
  const completedDates = new Map<string, Set<string>>();
  if (habitIds.length === 0) return completedDates;

  const logs = await db
    .select()
    .from(habitLogs)
    .where(
      and(
        inArray(habitLogs.habitId, habitIds),
        eq(habitLogs.completed, true),
        lte(habitLogs.date, dateKeyToLogDate(until))
      )
    );

  for (const log of logs) {
    if (!log.date) continue;
    const dates = completedDates.get(log.habitId) ?? new Set<string>();
    completedDates.set(log.habitId, dates.add(logDateToDateKey(log.date)));
  }
  return completedDates;
}

export async function countOpenHabits(
  db: Database,
  userId: string,
  space: string,
  dateKey: string
): Promise<number> {
  const activeHabits = await listHabits(db, { userId, space, activeOnly: true });
  const dueHabits = activeHabits.filter((habit) => isHabitDue(habit, dateKey));
  const completedDates = await fetchCompletedDates(
    db,
    dueHabits.map((habit) => habit.id),
    dateKey
  );

  return dueHabits.filter((habit) => !completedDates.get(habit.id)?.has(dateKey)).length;
}
