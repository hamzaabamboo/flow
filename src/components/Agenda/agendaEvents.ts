import type { ReactNode } from 'react';
import type { CalendarEvent, Habit } from '../../shared/types/calendar';
import { isDeclined, isEventTask } from '../../shared/utils/ownerAnswer';
import { isTaskCompleted } from '../../shared/utils/taskCompletion';
import {
  getJstDayEnd,
  getJstDayStart,
  getJstMsOfDay,
  shiftDateKey,
  toJstDateKey,
  toJstDayNumber
} from '../../shared/utils/timezone';

export type AgendaViewMode = 'day' | 'week';

export interface AgendaBuckets {
  byDay: Record<string, CalendarEvent[]>;
  overdue: CalendarEvent[];
  upcoming: CalendarEvent[];
  unscheduled: CalendarEvent[];
}

export interface TaskAction {
  value: string;
  label: string;
  icon: ReactNode;
  onClick: (task: CalendarEvent) => void;
}

export interface TaskHandlers {
  onToggleComplete: (event: CalendarEvent) => void;
  onTaskClick: (event: CalendarEvent) => void;
  onDuplicate: (event: CalendarEvent) => void;
  onDelete: (event: CalendarEvent) => void;
  onMove: (event: CalendarEvent) => void;
  onSkip: (event: CalendarEvent) => void;
  extraActions: TaskAction[];
}

export interface AgendaStats {
  todo: number;
  overdue: number;
  completed: number;
  total: number;
}

const END_OF_DAY_MS = (23 * 60 + 59) * 60 * 1000;
const PRIORITY_ORDER = ['urgent', 'high', 'medium', 'low'];

export const toLocalDate = (dateKey: string) => new Date(`${dateKey}T00:00:00`);

export const isExternalEvent = (event: CalendarEvent) => event.type === 'external';

export const isSeriesInstance = (event: CalendarEvent) =>
  Boolean(event.recurringPattern && event.instanceDate);

export const eventDateKey = (event: CalendarEvent) =>
  event.dueDate ? toJstDateKey(event.dueDate) : null;

export const isAllDay = (event: CalendarEvent) =>
  Boolean(event.dueDate) && getJstMsOfDay(new Date(event.dueDate!)) === 0;

const hasClockTime = (event: CalendarEvent) => {
  const msOfDay = event.dueDate ? getJstMsOfDay(new Date(event.dueDate)) : 0;
  return msOfDay > 0 && msOfDay < END_OF_DAY_MS;
};

export const formatEventTime = (event: CalendarEvent) =>
  hasClockTime(event)
    ? new Date(event.dueDate!).toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Tokyo'
      })
    : null;

export const isPastDue = (event: CalendarEvent, now: Date = new Date()) => {
  if (!event.dueDate || isTaskCompleted(event) || isExternalEvent(event) || isDeclined(event)) {
    return false;
  }
  return isAllDay(event) || isEventTask(event)
    ? eventDateKey(event)! < toJstDateKey(now)
    : new Date(event.dueDate) < now;
};

export const canCarryOver = (event: CalendarEvent) =>
  !isExternalEvent(event) &&
  !isEventTask(event) &&
  !isDeclined(event) &&
  (!event.recurringPattern || isSeriesInstance(event));

export const carriedDueDate = (event: CalendarEvent, dateKey: string, now: Date = new Date()) => {
  const dayStart = getJstDayStart(dateKey);
  if (!event.dueDate || isAllDay(event)) return dayStart;
  const sameTime = new Date(dayStart.getTime() + getJstMsOfDay(new Date(event.dueDate)));
  return sameTime > now ? sameTime : getJstDayEnd(dateKey);
};

export const planCarryOver = (events: CalendarEvent[], dateKey: string) => ({
  moves: events.map((event) => ({ event, dueDate: carriedDueDate(event, dateKey) })),
  mergeMissed: events.every((event) => isPastDue(event)),
  joinTargetDay: true
});

export const latestPerSeries = (events: CalendarEvent[]) => {
  const latest = new Map<string, CalendarEvent>();
  for (const event of events) {
    const known = latest.get(event.id);
    if (!known || (known.instanceDate ?? '') < (event.instanceDate ?? '')) {
      latest.set(event.id, event);
    }
  }
  return [...latest.values()];
};

export const weekStartKey = (dateKey: string) =>
  shiftDateKey(dateKey, -new Date(dateKey).getUTCDay());

export const visibleDateKeys = (dateKey: string, viewMode: AgendaViewMode) =>
  viewMode === 'day'
    ? [dateKey]
    : Array.from({ length: 7 }, (_, offset) => shiftDateKey(weekStartKey(dateKey), offset));

const dueTime = (event: CalendarEvent) =>
  event.dueDate ? new Date(event.dueDate).getTime() : Infinity;

const byDueTime = (a: CalendarEvent, b: CalendarEvent) =>
  dueTime(a) === dueTime(b) ? 0 : dueTime(a) - dueTime(b);

const priorityRank = (event: CalendarEvent) => {
  const rank = PRIORITY_ORDER.indexOf(event.priority ?? '');
  return rank === -1 ? PRIORITY_ORDER.length : rank;
};

const byPriorityThenAge = (a: CalendarEvent, b: CalendarEvent) =>
  priorityRank(a) - priorityRank(b) || (a.createdAt ?? '').localeCompare(b.createdAt ?? '');

export const listInDayOrder = (events: CalendarEvent[]) =>
  events.toSorted(
    (a, b) => Number(isDeclined(a)) - Number(isDeclined(b)) || dueTime(a) - dueTime(b)
  );

export const isOpen = (event: CalendarEvent) =>
  !isTaskCompleted(event) && !isExternalEvent(event) && !isDeclined(event);

export const nextTimedEvent = (events: CalendarEvent[], now: Date = new Date()) =>
  events
    .filter((event) => hasClockTime(event) && !isTaskCompleted(event) && !isDeclined(event))
    .find((event) => new Date(event.dueDate!) > now);

export const daysOverdue = (event: CalendarEvent, now: Date = new Date()) =>
  toJstDayNumber(now) - toJstDayNumber(new Date(event.dueDate!));

const RELATIVE_DAYS: Record<string, string> = { '-1': 'Yesterday', '0': 'Today', '1': 'Tomorrow' };

export const describeDay = (dateKey: string, today: string) => {
  const distance = Math.round((Date.parse(dateKey) - Date.parse(today)) / 86_400_000);
  return (
    RELATIVE_DAYS[distance] ??
    (distance > 0 ? `In ${distance} days` : `${Math.abs(distance)} days ago`)
  );
};

export function bucketEvents(
  events: CalendarEvent[],
  selectedDateKey: string,
  viewMode: AgendaViewMode
): AgendaBuckets {
  const dateKeys = visibleDateKeys(selectedDateKey, viewMode);
  const buckets: AgendaBuckets = {
    byDay: Object.fromEntries(dateKeys.map((key) => [key, []])),
    overdue: [],
    upcoming: [],
    unscheduled: []
  };

  for (const event of events.toSorted(byDueTime)) {
    const dateKey = eventDateKey(event);
    if (dateKey && dateKey in buckets.byDay) {
      buckets.byDay[dateKey].push(event);
      continue;
    }

    const needsNoAction = isTaskCompleted(event) || isExternalEvent(event) || isDeclined(event);
    if (viewMode === 'week' || needsNoAction) continue;

    if (!dateKey) buckets.unscheduled.push(event);
    else if (dateKey < selectedDateKey) buckets.overdue.push(event);
    else buckets.upcoming.push(event);
  }

  buckets.unscheduled.sort(byPriorityThenAge);
  return buckets;
}

export function countStats(
  { byDay, overdue }: AgendaBuckets,
  habits: Habit[],
  now: Date = new Date()
): AgendaStats {
  const planned = Object.values(byDay)
    .flat()
    .filter((event) => !isExternalEvent(event) && !isDeclined(event));
  const today = toJstDateKey(now);
  const missed = planned.filter(
    (event) => !isTaskCompleted(event) && eventDateKey(event)! < today
  ).length;
  const completed =
    planned.filter((event) => isTaskCompleted(event)).length +
    habits.filter((habit) => habit.completedToday).length;
  const total = planned.length + habits.length;

  return { completed, total, overdue: missed + overdue.length, todo: total - completed - missed };
}
