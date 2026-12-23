import { DEFAULT_REMINDER_MINUTES_BEFORE } from '../../shared/constants';
import type { Task } from '../../shared/types/board';
import { isDeclined } from '../../shared/utils/ownerAnswer';
import { getJstMsOfDay } from '../../shared/utils/timezone';
import { resolveRecurringInstances, type ResolveRecurringOptions } from '../utils/recurring';
import { isColumnDone } from '../utils/taskCompletion';

export interface ReminderTask {
  id: string;
  userId: string;
  title: string;
  dueDate: Date | null;
  labels: string[] | null;
  recurringPattern: string | null;
  recurringEndDate: Date | null;
  reminderMinutesBefore: number | null;
  createdAt: Date;
  column: {
    name: string;
    board: {
      id: string;
      settings: { reminderMinutesBefore?: number; enableAutoReminders?: boolean } | null;
    } | null;
  } | null;
}

export interface PlannedReminder {
  userId: string;
  taskId: string;
  reminderTime: Date;
  dueDate: Date;
  message: string;
}

type SeriesState = Partial<Pick<ResolveRecurringOptions, 'completionMap' | 'exceptionsMap'>>;

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const STANDARD_OFFSETS = [24 * 60, 6 * 60, 3 * 60, 60, 15, 0];
const ALL_DAY_REMINDER_HOUR = 9;

export const SERIES_HORIZON_MS = 2 * DAY_MS;
export const AUTO_REMINDER_PREFIX = 'Task due';

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'}`;

export function describeDue(minutesLeft: number, title: string): string {
  if (minutesLeft === 0) return `${AUTO_REMINDER_PREFIX} at deadline: ${title}`;
  if (minutesLeft % (24 * 60) === 0) {
    return `${AUTO_REMINDER_PREFIX} in ${plural(minutesLeft / (24 * 60), 'day')}: ${title}`;
  }
  if (minutesLeft % 60 === 0) {
    return `${AUTO_REMINDER_PREFIX} in ${plural(minutesLeft / 60, 'hour')}: ${title}`;
  }
  return `${AUTO_REMINDER_PREFIX} in ${plural(minutesLeft, 'minute')}: ${title}`;
}

const isAllDay = (dueDate: Date) => getJstMsOfDay(dueDate) === 0;

const planAllDay = (dueDate: Date, title: string, dayBefore: boolean) => {
  const thatMorning = new Date(dueDate.getTime() + ALL_DAY_REMINDER_HOUR * HOUR_MS);
  const today = { reminderTime: thatMorning, message: `${AUTO_REMINDER_PREFIX} today: ${title}` };
  if (!dayBefore) return [today];
  return [
    {
      reminderTime: new Date(thatMorning.getTime() - DAY_MS),
      message: `${AUTO_REMINDER_PREFIX} tomorrow: ${title}`
    },
    today
  ];
};

const planTimed = (dueDate: Date, title: string, offsets: Iterable<number>) =>
  [...new Set(offsets)]
    .toSorted((a, b) => b - a)
    .map((offset) => ({
      reminderTime: new Date(dueDate.getTime() - offset * MINUTE_MS),
      message: describeDue(offset, title)
    }));

export const isTaskClosed = (task: ReminderTask) =>
  Boolean(task.column && isColumnDone(task.column.name)) || isDeclined(task);

export function planReminders(
  task: ReminderTask,
  { completionMap = new Map(), exceptionsMap }: SeriesState,
  now: Date
): PlannedReminder[] {
  const settings = task.column?.board?.settings;
  const override = task.reminderMinutesBefore;
  const autoReminders = settings?.enableAutoReminders ?? true;
  if (isTaskClosed(task) || (!autoReminders && !override)) return [];

  const lead = Math.max(
    0,
    Math.floor(override ?? settings?.reminderMinutesBefore ?? DEFAULT_REMINDER_MINUTES_BEFORE)
  );
  const dates = task.recurringPattern
    ? resolveRecurringInstances({
        tasks: [task as unknown as Task],
        windowStart: new Date(now.getTime() - DAY_MS),
        windowEnd: new Date(now.getTime() + SERIES_HORIZON_MS),
        completionMap,
        exceptionsMap
      })
        .filter((instance) => !instance.completed)
        .map((instance) => ({ dueDate: new Date(instance.dueDate!), title: instance.title }))
    : task.dueDate
      ? [{ dueDate: task.dueDate, title: task.title }]
      : [];

  return dates.flatMap(({ dueDate, title }) => {
    const isSeries = Boolean(task.recurringPattern);
    const planned = isAllDay(dueDate)
      ? planAllDay(dueDate, title, !isSeries)
      : planTimed(dueDate, title, isSeries ? [lead] : [...STANDARD_OFFSETS, lead]);
    return planned
      .filter(({ reminderTime }) => reminderTime > now)
      .map((reminder) => ({ ...reminder, dueDate, userId: task.userId, taskId: task.id }));
  });
}
