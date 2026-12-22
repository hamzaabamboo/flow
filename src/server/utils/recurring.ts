import type { Task } from '../../shared/types/board';
import type { CalendarEvent } from '../../shared/types/calendar';
import { getTaskCompletionState } from './taskCompletion';
import { getJstDateComponents } from '../../shared/utils/timezone';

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

export const toInstanceDateKey = (date: Date) => {
  const { year, month, day } = getJstDateComponents(date);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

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

const isAfterRecurringEndDate = (instanceDateKey: string, recurringEndDate: Date | null) =>
  Boolean(recurringEndDate && instanceDateKey > toInstanceDateKey(recurringEndDate));

const isWithinWindow = (date: Date, startDate: Date, endDate: Date) =>
  date >= startDate && date <= endDate;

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

const generateRawOccurrences = (
  taskDueDate: Date,
  pattern: string,
  startDate: Date,
  effectiveEndDate: Date,
  recurringEndDate: Date | null
): Array<{ date: Date; instanceDate: string }> => {
  const results: Array<{ date: Date; instanceDate: string }> = [];

  if (pattern === 'daily') {
    const startDay = new Date(startDate);
    startDay.setUTCHours(0, 0, 0, 0);

    const taskStartDay = new Date(taskDueDate);
    taskStartDay.setUTCHours(0, 0, 0, 0);

    const currentDay = taskStartDay < startDay ? new Date(startDay) : new Date(taskStartDay);
    currentDay.setUTCHours(0, 0, 0, 0);

    for (
      ;
      currentDay.getTime() <= effectiveEndDate.getTime();
      currentDay.setUTCDate(currentDay.getUTCDate() + 1)
    ) {
      const instance = new Date(currentDay);
      instance.setUTCHours(taskDueDate.getUTCHours(), taskDueDate.getUTCMinutes(), 0, 0);
      if (!isWithinWindow(instance, startDate, effectiveEndDate)) continue;

      const dateStr = toInstanceDateKey(instance);
      if (isAfterRecurringEndDate(dateStr, recurringEndDate)) break;
      results.push({ date: instance, instanceDate: dateStr });
    }
  } else if (pattern === 'weekly') {
    const current = new Date(Math.max(taskDueDate.getTime(), startDate.getTime()));
    current.setUTCHours(taskDueDate.getUTCHours(), taskDueDate.getUTCMinutes(), 0, 0);

    for (
      ;
      current.getTime() <= effectiveEndDate.getTime();
      current.setUTCDate(current.getUTCDate() + 1)
    ) {
      if (current >= startDate && current.getUTCDay() === taskDueDate.getUTCDay()) {
        const dateStr = toInstanceDateKey(current);
        if (isAfterRecurringEndDate(dateStr, recurringEndDate)) break;
        results.push({ date: new Date(current), instanceDate: dateStr });
      }
    }
  } else if (pattern === 'biweekly') {
    const current = new Date(Math.max(taskDueDate.getTime(), startDate.getTime()));
    current.setUTCHours(taskDueDate.getUTCHours(), taskDueDate.getUTCMinutes(), 0, 0);

    for (
      ;
      current.getTime() <= effectiveEndDate.getTime();
      current.setUTCDate(current.getUTCDate() + 1)
    ) {
      if (current >= startDate && current.getUTCDay() === taskDueDate.getUTCDay()) {
        const weeksDiff = Math.floor(
          (current.getTime() - taskDueDate.getTime()) / (7 * 24 * 60 * 60 * 1000)
        );
        if (weeksDiff % 2 === 0) {
          const dateStr = toInstanceDateKey(current);
          if (isAfterRecurringEndDate(dateStr, recurringEndDate)) break;
          results.push({ date: new Date(current), instanceDate: dateStr });
        }
      }
    }
  } else if (pattern === 'monthly') {
    const current = new Date(taskDueDate);
    current.setUTCHours(taskDueDate.getUTCHours(), taskDueDate.getUTCMinutes(), 0, 0);

    for (
      ;
      current.getTime() <= effectiveEndDate.getTime();
      current.setUTCMonth(current.getUTCMonth() + 1)
    ) {
      if (current >= startDate) {
        const dateStr = toInstanceDateKey(current);
        if (isAfterRecurringEndDate(dateStr, recurringEndDate)) break;
        results.push({ date: new Date(current), instanceDate: dateStr });
      }
    }
  } else if (pattern === 'end_of_month') {
    const current = new Date(taskDueDate);
    current.setUTCDate(1);
    current.setUTCHours(taskDueDate.getUTCHours(), taskDueDate.getUTCMinutes(), 0, 0);

    for (
      ;
      current.getTime() <= effectiveEndDate.getTime();
      current.setUTCMonth(current.getUTCMonth() + 1)
    ) {
      const lastDayTimestamp = Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 0);
      const lastDay = new Date(lastDayTimestamp);
      lastDay.setUTCHours(taskDueDate.getUTCHours(), taskDueDate.getUTCMinutes(), 0, 0);

      if (lastDay >= startDate && lastDay <= effectiveEndDate) {
        const dateStr = toInstanceDateKey(lastDay);
        if (isAfterRecurringEndDate(dateStr, recurringEndDate)) break;
        results.push({ date: new Date(lastDay), instanceDate: dateStr });
      }
    }
  }

  return results;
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

    const pattern = task.recurringPattern.toLowerCase();
    const recurringEndDate = task.recurringEndDate ? new Date(task.recurringEndDate) : null;
    const effectiveEndDate =
      recurringEndDate && recurringEndDate < windowEnd ? recurringEndDate : windowEnd;

    const knownPatterns = new Set(['daily', 'weekly', 'biweekly', 'monthly', 'end_of_month']);
    if (!knownPatterns.has(pattern)) {
      if (isInModeWindow(taskDueDate, windowStart, windowEnd, mode)) {
        events.push({
          ...formattedTask,
          dueDate: task.dueDate,
          completed: getTaskCompletionState(task)
        });
      }
      continue;
    }

    const taskExceptions = exceptionsMap?.get(task.id);
    const taskCompletedDates = completionMap.get(task.id);
    const emittedKeys = new Set<string>();
    const taskEvents: CalendarEvent[] = [];

    const rawOccurrences = generateRawOccurrences(
      taskDueDate,
      pattern,
      windowStart,
      effectiveEndDate,
      recurringEndDate
    );

    for (const occ of rawOccurrences) {
      const exc = taskExceptions?.get(occ.instanceDate);
      if (exc?.kind === 'skip') {
        emittedKeys.add(occ.instanceDate);
        continue;
      }

      if (exc?.kind === 'move' && exc.movedTo) {
        const movedToDate = exc.movedTo instanceof Date ? exc.movedTo : new Date(exc.movedTo);
        emittedKeys.add(occ.instanceDate);
        if (isInModeWindow(movedToDate, windowStart, windowEnd, mode)) {
          const isCompleted = taskCompletedDates?.has(occ.instanceDate) ?? false;
          if (mode === 'overdue' && isCompleted) continue;
          taskEvents.push(
            buildRecurringEvent(formattedTask, movedToDate, occ.instanceDate, isCompleted, exc)
          );
        }
        continue;
      }

      if (!isInModeWindow(occ.date, windowStart, windowEnd, mode)) continue;
      if (emittedKeys.has(occ.instanceDate)) continue;
      emittedKeys.add(occ.instanceDate);
      const isCompleted = taskCompletedDates?.has(occ.instanceDate) ?? false;
      if (mode === 'overdue' && isCompleted) continue;
      taskEvents.push(
        buildRecurringEvent(formattedTask, occ.date, occ.instanceDate, isCompleted, exc)
      );
    }

    if (taskExceptions) {
      for (const exc of taskExceptions.values()) {
        if (exc.kind !== 'move' || !exc.movedTo) continue;
        if (emittedKeys.has(exc.instanceDate)) continue;
        const movedToDate = exc.movedTo instanceof Date ? exc.movedTo : new Date(exc.movedTo);
        if (!isInModeWindow(movedToDate, windowStart, windowEnd, mode)) continue;
        const isCompleted = taskCompletedDates?.has(exc.instanceDate) ?? false;
        if (mode === 'overdue' && isCompleted) continue;
        emittedKeys.add(exc.instanceDate);
        taskEvents.push(
          buildRecurringEvent(formattedTask, movedToDate, exc.instanceDate, isCompleted, exc)
        );
      }
    }

    if (mode === 'overdue' && maxOverduePerTask && taskEvents.length > maxOverduePerTask) {
      taskEvents.sort((a, b) => {
        const aTime = a.dueDate ? new Date(a.dueDate).getTime() : 0;
        const bTime = b.dueDate ? new Date(b.dueDate).getTime() : 0;
        return bTime - aTime;
      });
      events.push(...taskEvents.slice(0, maxOverduePerTask));
    } else {
      events.push(...taskEvents);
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
