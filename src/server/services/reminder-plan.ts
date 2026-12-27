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
const EARLY_OFFSETS = [24 * 60, 6 * 60, 3 * 60];
const LATE_OFFSETS = [60, 15, 0];
const ALL_DAY_REMINDER_HOUR = 9;
const EVENING_MS = 22 * HOUR_MS;
const NIGHT_START_MS = 23 * HOUR_MS;
const NIGHT_END_MS = 7 * HOUR_MS;

export const SERIES_HORIZON_MS = 2 * DAY_MS;
export const AUTO_REMINDER_PREFIX = 'Task due';

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'}`;

export function describeDue(exactMinutes: number, title: string): string {
  const minutesLeft = Math.round(exactMinutes);
  if (minutesLeft === 0) return `${AUTO_REMINDER_PREFIX} at deadline: ${title}`;
  if (minutesLeft % (24 * 60) === 0) {
    return `${AUTO_REMINDER_PREFIX} in ${plural(minutesLeft / (24 * 60), 'day')}: ${title}`;
  }
  if (minutesLeft % 60 === 0) {
    return `${AUTO_REMINDER_PREFIX} in ${plural(minutesLeft / 60, 'hour')}: ${title}`;
  }
  const hours = Math.floor(minutesLeft / 60);
  const time = [hours && plural(hours, 'hour'), plural(minutesLeft % 60, 'minute')]
    .filter(Boolean)
    .join(' ');
  return `${AUTO_REMINDER_PREFIX} in ${time}: ${title}`;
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

const beforeNight = (time: Date) => {
  const msOfDay = getJstMsOfDay(time);
  if (msOfDay >= NIGHT_START_MS) return new Date(time.getTime() - msOfDay + EVENING_MS);
  if (msOfDay < NIGHT_END_MS) return new Date(time.getTime() - msOfDay + EVENING_MS - DAY_MS);
  return time;
};

const minutesBefore = (dueDate: Date, time: Date) =>
  (dueDate.getTime() - time.getTime()) / MINUTE_MS;

const moveOutOfNight = (dueDate: Date, offset: number) =>
  minutesBefore(dueDate, beforeNight(new Date(dueDate.getTime() - offset * MINUTE_MS)));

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
  if (!task.dueDate || isTaskClosed(task) || (!autoReminders && !override)) return [];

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
    : [{ dueDate: task.dueDate, title: task.title }];

  return dates.flatMap(({ dueDate, title }) => {
    const isSeries = Boolean(task.recurringPattern);
    const planned = isAllDay(dueDate)
      ? planAllDay(dueDate, title, !isSeries)
      : planTimed(
          dueDate,
          title,
          isSeries
            ? [lead]
            : [
                ...EARLY_OFFSETS.map((offset) => moveOutOfNight(dueDate, offset)),
                ...LATE_OFFSETS,
                lead
              ]
        );
    return planned
      .filter(({ reminderTime }) => reminderTime > now)
      .map((reminder) => ({ ...reminder, dueDate, userId: task.userId, taskId: task.id }));
  });
}
