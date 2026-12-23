import type { Task } from '../../shared/types/board';
import type { CalendarEvent } from '../../shared/types/calendar';
import { getTaskCompletionState } from './taskCompletion';
import {
  fromJstDayNumber,
  getJstMsOfDay,
  toJstDateKey,
  toJstDayNumber
} from '../../shared/utils/timezone';

type RecurringTaskSource = Task | CalendarEvent;

export interface RecurrenceExceptionRecord {
  taskId: string;
  instanceDate: string;
  kind: 'skip' | 'move' | 'override';
  movedTo?: Date | string | null;
  titleOverride?: string | null;
  descriptionOverride?: string | null;
  linkOverride?: string | null;
  note?: string | null;
}

export interface ResolveRecurringOptions {
  tasks: RecurringTaskSource[];
  windowStart: Date;
  windowEnd: Date;
  completionMap: Map<string, Set<string>>;
  exceptionsMap?: Map<string, Map<string, RecurrenceExceptionRecord>>;
  mode?: 'agenda' | 'overdue' | 'upcoming';
  referenceNow?: Date;
  maxOverduePerTask?: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const DAYS_PER_STEP = new Map([
  ['daily', 1],
  ['weekly', 7],
  ['biweekly', 14]
]);
const MONTHS_PER_STEP = new Map([
  ['monthly', 1],
  ['end_of_month', 1],
  ['yearly', 12]
]);

export const toInstanceDateKey = (date: Date) => toJstDateKey(date);

export const isSeriesEndedBy = (
  recurringEndDate: Date | string | null | undefined,
  referenceDate: Date
) => {
  if (!recurringEndDate) return false;
  const endDate = recurringEndDate instanceof Date ? recurringEndDate : new Date(recurringEndDate);
  if (Number.isNaN(endDate.getTime())) return false;
  return toInstanceDateKey(endDate) <= toInstanceDateKey(referenceDate);
};

export function buildExceptionsMap(
  exceptions: RecurrenceExceptionRecord[]
): Map<string, Map<string, RecurrenceExceptionRecord>> {
  const map = new Map<string, Map<string, RecurrenceExceptionRecord>>();
  for (const exc of exceptions) {
    if (!map.has(exc.taskId)) {
      map.set(exc.taskId, new Map());
    }
    map.get(exc.taskId)!.set(exc.instanceDate, exc);
  }
  return map;
}

const buildRecurringEvent = (
  formattedTask: CalendarEvent,
  dueDate: Date,
  instanceDate: string,
  isCompleted: boolean,
  exception?: RecurrenceExceptionRecord
): CalendarEvent => {
  const event: CalendarEvent = {
    ...formattedTask,
    dueDate,
    completed: isCompleted,
    completionState: isCompleted ? 'completed' : 'active',
    instanceDate
  };

  if (exception) {
    event.exceptionKind = exception.kind;
    if (exception.titleOverride) event.title = exception.titleOverride;
    if (exception.descriptionOverride !== null && exception.descriptionOverride !== undefined) {
      event.description = exception.descriptionOverride;
    }
    if (exception.linkOverride !== null && exception.linkOverride !== undefined) {
      event.link = exception.linkOverride;
    }
    if (exception.note) event.exceptionNote = exception.note;
    if (exception.kind === 'move') event.movedFrom = instanceDate;
  }

  return event;
};

const dueTime = (event: CalendarEvent) => new Date(event.dueDate!).getTime();

const listMonthlyOccurrenceDays = (
  pattern: string,
  step: number,
  anchorDay: number,
  firstDay: number,
  lastDay: number
): number[] => {
  const days: number[] = [];
  const anchor = new Date(anchorDay * DAY_MS);
  const first = new Date(firstDay * DAY_MS);
  const anchorMonth = anchor.getUTCFullYear() * 12 + anchor.getUTCMonth();
  const firstMonth = first.getUTCFullYear() * 12 + first.getUTCMonth();
  const skippedSteps = Math.max(0, Math.floor((firstMonth - anchorMonth) / step));

  for (let month = anchorMonth + skippedSteps * step; ; month += step) {
    const year = Math.floor(month / 12);
    const lastDayOfMonth = new Date(Date.UTC(year, (month % 12) + 1, 0)).getUTCDate();
    const dayOfMonth =
      pattern === 'end_of_month' ? lastDayOfMonth : Math.min(anchor.getUTCDate(), lastDayOfMonth);
    const day = Date.UTC(year, month % 12, dayOfMonth) / DAY_MS;

    if (day > lastDay) return days;
    if (day >= firstDay) days.push(day);
  }
};

const listOccurrenceDays = (
  pattern: string,
  anchorDay: number,
  firstDay: number,
  lastDay: number
): number[] => {
  const months = MONTHS_PER_STEP.get(pattern);
  if (months) return listMonthlyOccurrenceDays(pattern, months, anchorDay, firstDay, lastDay);

  const step = DAYS_PER_STEP.get(pattern);
  if (!step) return anchorDay >= firstDay && anchorDay <= lastDay ? [anchorDay] : [];

  const days: number[] = [];
  const skippedSteps = Math.max(0, Math.ceil((firstDay - anchorDay) / step));
  for (let day = anchorDay + skippedSteps * step; day <= lastDay; day += step) {
    days.push(day);
  }
  return days;
};

const isInModeWindow = (
  dueDate: Date,
  windowStart: Date,
  windowEnd: Date,
  mode: 'agenda' | 'overdue' | 'upcoming'
) => {
  if (mode === 'overdue') {
    return dueDate >= windowStart && dueDate < windowEnd;
  }
  if (mode === 'upcoming') {
    return dueDate > windowStart && dueDate <= windowEnd;
  }
  return dueDate >= windowStart && dueDate <= windowEnd;
};

export function resolveRecurringInstances({
  tasks,
  windowStart,
  windowEnd,
  completionMap,
  exceptionsMap,
  mode = 'agenda',
  referenceNow,
  maxOverduePerTask
}: ResolveRecurringOptions): CalendarEvent[] {
  const events: CalendarEvent[] = [];

  for (const task of tasks) {
    if (!task.dueDate && !task.recurringPattern) continue;

    const taskDueDate = task.dueDate
      ? new Date(task.dueDate)
      : task.createdAt
        ? new Date(task.createdAt)
        : new Date(windowStart);

    const formattedTask: CalendarEvent = {
      ...(task as unknown as CalendarEvent),
      space: task.space,
      type: 'task' as const
    };

    if (!task.recurringPattern) {
      if (isInModeWindow(taskDueDate, windowStart, windowEnd, mode)) {
        const completed = getTaskCompletionState(task);
        if (mode === 'overdue' && completed) continue;
        events.push({
          ...formattedTask,
          completed
        });
      }
      continue;
    }

    if (mode === 'overdue' && isSeriesEndedBy(task.recurringEndDate, referenceNow ?? windowEnd)) {
      continue;
    }

    const anchorDay = toJstDayNumber(taskDueDate);
    const timeOfDay = Math.floor(getJstMsOfDay(taskDueDate) / MINUTE_MS) * MINUTE_MS;
    const seriesEndDay = task.recurringEndDate
      ? toJstDayNumber(new Date(task.recurringEndDate))
      : Infinity;
    const taskExceptions = exceptionsMap?.get(task.id);
    const taskCompletedDates = completionMap.get(task.id);
    const taskEvents: CalendarEvent[] = [];

    const addInstance = (
      dueDate: Date,
      instanceDate: string,
      exception?: RecurrenceExceptionRecord
    ) => {
      if (!isInModeWindow(dueDate, windowStart, windowEnd, mode)) return;
      const isCompleted = taskCompletedDates?.has(instanceDate) ?? false;
      if (mode === 'overdue' && isCompleted) return;
      taskEvents.push(
        buildRecurringEvent(formattedTask, dueDate, instanceDate, isCompleted, exception)
      );
    };

    const occurrenceDays = listOccurrenceDays(
      task.recurringPattern.toLowerCase(),
      anchorDay,
      toJstDayNumber(windowStart),
      Math.min(toJstDayNumber(windowEnd), seriesEndDay)
    );

    for (const day of occurrenceDays) {
      const occurrence = fromJstDayNumber(day, timeOfDay);
      const instanceDate = toInstanceDateKey(occurrence);
      const exception = taskExceptions?.get(instanceDate);
      const isMovedAway = exception?.kind === 'move' && exception.movedTo;
      if (exception?.kind === 'skip' || isMovedAway) continue;
      addInstance(occurrence, instanceDate, exception);
    }

    for (const exception of taskExceptions?.values() ?? []) {
      if (exception.kind !== 'move' || !exception.movedTo) continue;
      if (Date.parse(exception.instanceDate) / DAY_MS > seriesEndDay) continue;
      addInstance(new Date(exception.movedTo), exception.instanceDate, exception);
    }

    if (mode === 'overdue' && maxOverduePerTask && taskEvents.length > maxOverduePerTask) {
      taskEvents.sort((a, b) => dueTime(b) - dueTime(a));
      events.push(...taskEvents.slice(0, maxOverduePerTask));
    } else {
      events.push(...taskEvents.toSorted((a, b) => dueTime(a) - dueTime(b)));
    }
  }

  return events;
}

export function expandRecurringTasks(
  tasks: RecurringTaskSource[],
  startDate: Date,
  endDate: Date,
  completionMap: Map<string, Set<string>>,
  exceptionsMap?: Map<string, Map<string, RecurrenceExceptionRecord>>
): CalendarEvent[] {
  return resolveRecurringInstances({
    tasks,
    windowStart: startDate,
    windowEnd: endDate,
    completionMap,
    exceptionsMap,
    mode: 'agenda'
  });
}
