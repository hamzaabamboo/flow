import { shiftDateKey, toJstDateKey } from '../../shared/utils/timezone';

export interface HabitSchedule {
  frequency: string;
  targetDays: number[] | null;
}

export const dateKeyToLogDate = (dateKey: string) => new Date(`${dateKey}T00:00:00.000Z`);

export const logDateToDateKey = (date: Date) => date.toISOString().slice(0, 10);

const findEarliest = (dateKeys: Set<string>) => [...dateKeys].toSorted()[0];

export function isHabitDue(habit: HabitSchedule, dateKey: string): boolean {
  if (habit.frequency === 'daily') return true;
  if (habit.frequency !== 'weekly') return false;
  return habit.targetDays?.includes(dateKeyToLogDate(dateKey).getUTCDay()) ?? false;
}

export function calculateStreak(
  habit: HabitSchedule,
  completedDates: Set<string>,
  asOf: string
): number {
  const earliest = findEarliest(completedDates);
  if (!earliest) return 0;

  let streak = 0;
  for (let dateKey = asOf; dateKey >= earliest; dateKey = shiftDateKey(dateKey, -1)) {
    if (!isHabitDue(habit, dateKey)) continue;
    if (completedDates.has(dateKey)) streak++;
    else if (dateKey !== asOf) break;
  }
  return streak;
}

export function calculateHabitStats(
  habit: HabitSchedule & { createdAt: Date },
  completedDates: Set<string>,
  today: string
) {
  const createdOn = toJstDateKey(habit.createdAt);
  const earliest = findEarliest(completedDates);
  const start = earliest && earliest < createdOn ? earliest : createdOn;

  let expectedOccurrences = 0;
  let completedOccurrences = 0;
  for (let dateKey = start; dateKey <= today; dateKey = shiftDateKey(dateKey, 1)) {
    if (!isHabitDue(habit, dateKey)) continue;
    const completed = completedDates.has(dateKey);
    if (dateKey === today && !completed) continue;
    expectedOccurrences++;
    if (completed) completedOccurrences++;
  }

  return {
    totalCompletions: completedDates.size,
    expectedOccurrences,
    completionRate:
      expectedOccurrences > 0 ? Math.round((completedOccurrences / expectedOccurrences) * 100) : 0
  };
}
