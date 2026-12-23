import { and, between, eq, gt, inArray, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
import {
  boards,
  columns,
  externalCalendars,
  subtasks,
  taskCompletions,
  taskRecurrenceExceptions,
  tasks
} from '../../../drizzle/schema';
import type { Database } from '../db';
import { logger } from '../logger';
import {
  buildExceptionsMap,
  resolveRecurringInstances,
  type RecurrenceExceptionRecord
} from '../utils/recurring';
import { convertIcalToEvents, fetchAndParseIcal } from '../utils/ical-parser';
import { getTaskCompletionState } from '../utils/taskCompletion';
import { getJstDayStart, toJstDateKey } from '../../shared/utils/timezone';
import type { CalendarEvent } from '../../shared/types/calendar';

export type AgendaSpace = 'all' | 'work' | 'personal';

export interface AgendaRange {
  userId: string;
  start: Date;
  end: Date;
  space: AgendaSpace;
  includeOverdue?: boolean;
  includeNoDueDate?: boolean;
  includeUpcoming?: boolean;
  now?: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const OVERDUE_LOOKBACK_DAYS = 30;
const UPCOMING_DAYS = 14;
const MAX_OVERDUE_PER_SERIES = 3;

const agendaTaskFields = {
  id: tasks.id,
  columnId: tasks.columnId,
  userId: tasks.userId,
  title: tasks.title,
  description: tasks.description,
  dueDate: tasks.dueDate,
  priority: tasks.priority,
  noteId: tasks.noteId,
  labels: tasks.labels,
  recurringPattern: tasks.recurringPattern,
  recurringEndDate: tasks.recurringEndDate,
  parentTaskId: tasks.parentTaskId,
  metadata: tasks.metadata,
  createdAt: tasks.createdAt,
  updatedAt: tasks.updatedAt,
  space: boards.space,
  boardId: boards.id,
  boardName: boards.name,
  columnName: columns.name
};

const notDone = sql`lower(trim(coalesce(${columns.name}, ''))) not in ('done', 'completed')`;

const selectAgendaTasks = (db: Database, range: AgendaRange, overdueBefore: Date) => {
  const upcomingEnd = new Date(range.end.getTime() + UPCOMING_DAYS * DAY_MS);

  return db
    .select(agendaTaskFields)
    .from(tasks)
    .leftJoin(columns, eq(tasks.columnId, columns.id))
    .leftJoin(boards, eq(columns.boardId, boards.id))
    .where(
      and(
        eq(tasks.userId, range.userId),
        range.space === 'all' ? undefined : eq(boards.space, range.space),
        or(
          isNotNull(tasks.recurringPattern),
          between(tasks.dueDate, range.start, range.end),
          range.includeOverdue ? and(lte(tasks.dueDate, overdueBefore), notDone) : undefined,
          range.includeUpcoming
            ? and(gt(tasks.dueDate, range.end), lte(tasks.dueDate, upcomingEnd), notDone)
            : undefined,
          range.includeNoDueDate ? and(isNull(tasks.dueDate), notDone) : undefined
        )
      )
    );
};

type AgendaTaskRow = Awaited<ReturnType<typeof selectAgendaTasks>>[number];
type SubtaskRow = typeof subtasks.$inferSelect;

const toIso = (date: Date | string | null | undefined) =>
  date ? new Date(date).toISOString() : undefined;

const formatTask = (task: AgendaTaskRow, taskSubtasks: SubtaskRow[]): CalendarEvent => {
  const completed = getTaskCompletionState(task);
  return {
    ...(task as unknown as CalendarEvent),
    type: 'task',
    description: task.description ?? undefined,
    dueDate: toIso(task.dueDate),
    priority: task.priority ?? undefined,
    labels: task.labels ?? undefined,
    recurringPattern: task.recurringPattern ?? undefined,
    recurringEndDate: toIso(task.recurringEndDate),
    parentTaskId: task.parentTaskId ?? undefined,
    space: task.space ?? undefined,
    boardId: task.boardId ?? undefined,
    boardName: task.boardName ?? undefined,
    columnName: task.columnName ?? undefined,
    completed,
    completionState: completed ? 'completed' : 'active',
    link: task.metadata?.link ?? undefined,
    createdAt: toIso(task.createdAt),
    updatedAt: toIso(task.updatedAt),
    subtasks: taskSubtasks.map((subtask) => ({ ...subtask, completed: subtask.completed ?? false }))
  };
};

export async function loadExceptions(db: Database, taskIds: string[]) {
  const rows = taskIds.length
    ? await db
        .select()
        .from(taskRecurrenceExceptions)
        .where(inArray(taskRecurrenceExceptions.taskId, taskIds))
    : [];
  return buildExceptionsMap(rows as RecurrenceExceptionRecord[]);
}

export async function loadCompletions(
  db: Database,
  taskIds: string[],
  from: Date,
  to: Date,
  exceptions: Awaited<ReturnType<typeof loadExceptions>>
) {
  const completionMap = new Map<string, Set<string>>();
  if (!taskIds.length) return completionMap;

  const movedDates = [...exceptions.values()].flatMap((byDate) =>
    [...byDate.values()].filter((exc) => exc.kind === 'move').map((exc) => exc.instanceDate)
  );
  const rows = await db
    .select()
    .from(taskCompletions)
    .where(
      and(
        inArray(taskCompletions.taskId, taskIds),
        or(
          between(taskCompletions.completedDate, toJstDateKey(from), toJstDateKey(to)),
          movedDates.length ? inArray(taskCompletions.completedDate, movedDates) : undefined
        )
      )
    );

  for (const { taskId, completedDate } of rows) {
    if (!completionMap.has(taskId)) completionMap.set(taskId, new Set());
    completionMap.get(taskId)!.add(completedDate);
  }
  return completionMap;
}

const dedupeEvents = (events: CalendarEvent[]) => {
  const unique = new Map<string, CalendarEvent>();
  for (const event of events) {
    const key = `${event.id}|${event.instanceDate ?? ''}`;
    if (!unique.has(key)) unique.set(key, event);
  }
  return [...unique.values()];
};

const nextOpenInstances = (events: CalendarEvent[]) => {
  const listedSeries = new Set<string>();
  return events.filter((event) => {
    if (event.completed) return false;
    if (event.exceptionKind === 'move') return true;
    if (listedSeries.has(event.id)) return false;
    listedSeries.add(event.id);
    return true;
  });
};

export async function loadTaskEvents(db: Database, range: AgendaRange): Promise<CalendarEvent[]> {
  const now = range.now ?? new Date();
  const startOfToday = getJstDayStart(toJstDateKey(now));
  const overdueBefore = range.start < startOfToday ? range.start : startOfToday;
  const lookbackStart = new Date(overdueBefore.getTime() - OVERDUE_LOOKBACK_DAYS * DAY_MS);
  const upcomingEnd = new Date(range.end.getTime() + UPCOMING_DAYS * DAY_MS);

  const rows = await selectAgendaTasks(db, range, overdueBefore);
  const taskIds = rows.map((row) => row.id);
  const recurringIds = rows.filter((row) => row.recurringPattern).map((row) => row.id);

  const [subtaskRows, exceptionsMap] = await Promise.all([
    taskIds.length
      ? db.select().from(subtasks).where(inArray(subtasks.taskId, taskIds)).orderBy(subtasks.order)
      : [],
    loadExceptions(db, recurringIds)
  ]);
  const completionMap = await loadCompletions(
    db,
    recurringIds,
    range.includeOverdue ? lookbackStart : range.start,
    range.includeUpcoming ? upcomingEnd : range.end,
    exceptionsMap
  );

  const events = rows.map((row) =>
    formatTask(
      row,
      subtaskRows.filter((subtask) => subtask.taskId === row.id)
    )
  );
  const shared = { tasks: events, completionMap, exceptionsMap };

  const found = resolveRecurringInstances({
    ...shared,
    windowStart: range.start,
    windowEnd: range.end
  });

  if (range.includeOverdue) {
    found.push(
      ...events.filter(
        (event) =>
          !event.recurringPattern &&
          !event.completed &&
          event.dueDate &&
          new Date(event.dueDate) < overdueBefore
      ),
      ...resolveRecurringInstances({
        ...shared,
        tasks: events.filter((event) => event.recurringPattern && event.dueDate),
        windowStart: lookbackStart,
        windowEnd: overdueBefore,
        mode: 'overdue',
        referenceNow: overdueBefore,
        maxOverduePerTask: MAX_OVERDUE_PER_SERIES
      })
    );
  }

  if (range.includeUpcoming) {
    const upcoming = resolveRecurringInstances({
      ...shared,
      windowStart: range.end,
      windowEnd: upcomingEnd,
      mode: 'upcoming'
    });
    found.push(...nextOpenInstances(upcoming));
  }

  if (range.includeNoDueDate) {
    found.push(
      ...events.filter((event) => !event.dueDate && !event.recurringPattern && !event.completed)
    );
  }

  return dedupeEvents(found);
}

export async function loadExternalEvents(
  db: Database,
  range: AgendaRange
): Promise<CalendarEvent[]> {
  try {
    const calendars = await db
      .select()
      .from(externalCalendars)
      .where(
        and(
          eq(externalCalendars.userId, range.userId),
          eq(externalCalendars.enabled, true),
          range.space === 'all' ? undefined : eq(externalCalendars.space, range.space)
        )
      );

    const results = await Promise.all(
      calendars.map(async (calendar) => {
        try {
          return convertIcalToEvents(
            await fetchAndParseIcal(calendar.icalUrl),
            range.start,
            range.end,
            calendar.id,
            calendar.name,
            calendar.color
          );
        } catch (error) {
          logger.error(error, `Failed to fetch external calendar: ${calendar.name}`);
          return [];
        }
      })
    );
    return results.flat();
  } catch (error) {
    logger.error(error, 'Failed to fetch external calendars');
    return [];
  }
}

const dueTime = (event: CalendarEvent) =>
  event.dueDate ? new Date(event.dueDate).getTime() : Infinity;

export const sortByDueDate = (events: CalendarEvent[]) =>
  events.toSorted((a, b) => {
    const [aTime, bTime] = [dueTime(a), dueTime(b)];
    return aTime === bTime ? 0 : aTime - bTime;
  });
