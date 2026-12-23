import { and, eq, gte, inArray } from 'drizzle-orm';
import {
  subtasks,
  taskCompletions,
  taskRecurrenceExceptions,
  tasks
} from '../../../drizzle/schema';
import type { Database } from '../db';
import type { Task } from '../../shared/types/board';
import {
  getJstDayEnd,
  getJstDayStart,
  shiftDateKey,
  toJstDateKey
} from '../../shared/utils/timezone';
import { buildExceptionsMap, resolveRecurringInstances } from '../utils/recurring';
import { normalizeRecurringEndDate, resolveInstanceDate } from '../utils/task-dates';

export type TaskRow = typeof tasks.$inferSelect;

export interface InstanceChange {
  action: 'skip' | 'move' | 'override' | 'restore' | 'complete';
  movedTo?: string;
  titleOverride?: string | null;
  descriptionOverride?: string | null;
  linkOverride?: string | null;
  note?: string | null;
  completed?: boolean;
}

export interface SeriesSplit {
  newDueDate?: string;
  newPattern?: string;
  newEndDate?: string | null;
  title?: string;
  description?: string;
}

export async function setInstanceCompletion(
  db: Database,
  task: Pick<TaskRow, 'id' | 'userId'>,
  instanceDate: string,
  completed: boolean
) {
  const instance = and(
    eq(taskCompletions.taskId, task.id),
    eq(taskCompletions.completedDate, instanceDate)
  );

  if (!completed) {
    await db.delete(taskCompletions).where(instance);
    return;
  }

  const existing = await db.select().from(taskCompletions).where(instance);
  if (existing.length === 0) {
    await db.insert(taskCompletions).values({
      taskId: task.id,
      completedDate: instanceDate,
      userId: task.userId
    });
  }
}

export async function changeInstance(
  db: Database,
  task: TaskRow,
  instanceDate: string,
  change: InstanceChange
) {
  if (change.action === 'complete') {
    const completed = change.completed ?? true;
    await setInstanceCompletion(db, task, instanceDate, completed);
    return { success: true, action: change.action, taskId: task.id, instanceDate, completed };
  }

  const instance = and(
    eq(taskRecurrenceExceptions.taskId, task.id),
    eq(taskRecurrenceExceptions.instanceDate, instanceDate)
  );

  if (change.action === 'restore') {
    await db.delete(taskRecurrenceExceptions).where(instance);
    return { success: true, action: change.action, taskId: task.id, instanceDate };
  }

  const values = {
    kind: change.action,
    movedTo:
      change.action === 'move' && change.movedTo
        ? resolveInstanceDate(change.movedTo, task.dueDate)
        : null,
    titleOverride: change.titleOverride ?? null,
    descriptionOverride: change.descriptionOverride ?? null,
    linkOverride: change.linkOverride ?? null,
    note: change.note ?? null,
    updatedAt: new Date()
  };

  const [existing] = await db.select().from(taskRecurrenceExceptions).where(instance);
  const [exception] = existing
    ? await db
        .update(taskRecurrenceExceptions)
        .set(values)
        .where(eq(taskRecurrenceExceptions.id, existing.id))
        .returning()
    : await db
        .insert(taskRecurrenceExceptions)
        .values({ taskId: task.id, userId: task.userId, instanceDate, ...values })
        .returning();

  return { success: true, action: change.action, exception };
}

export async function splitSeries(
  db: Database,
  task: TaskRow,
  effectiveDate: string,
  split: SeriesSplit
) {
  const changes = {
    title: split.title ?? task.title,
    description: split.description ?? task.description,
    dueDate: resolveInstanceDate(split.newDueDate ?? effectiveDate, task.dueDate),
    recurringPattern: split.newPattern ?? task.recurringPattern,
    recurringEndDate:
      split.newEndDate === undefined
        ? task.recurringEndDate
        : normalizeRecurringEndDate(split.newEndDate)
  };

  if (task.dueDate && toJstDateKey(task.dueDate) >= effectiveDate) {
    const [changed] = await db
      .update(tasks)
      .set({ ...changes, updatedAt: new Date() })
      .where(eq(tasks.id, task.id))
      .returning();
    return { previousTask: changed, newTask: changed };
  }

  return db.transaction(async (tx) => {
    const [previousTask] = await tx
      .update(tasks)
      .set({
        recurringEndDate: getJstDayEnd(shiftDateKey(effectiveDate, -1)),
        updatedAt: new Date()
      })
      .where(eq(tasks.id, task.id))
      .returning();

    const [newTask] = await tx
      .insert(tasks)
      .values({
        ...changes,
        columnId: task.columnId,
        userId: task.userId,
        priority: task.priority,
        labels: task.labels ?? [],
        parentTaskId: task.id,
        reminderMinutesBefore: task.reminderMinutesBefore,
        metadata: task.metadata ?? {}
      })
      .returning();

    const steps = await tx.select().from(subtasks).where(eq(subtasks.taskId, task.id));
    if (steps.length > 0) {
      await tx
        .insert(subtasks)
        .values(steps.map(({ title, order }) => ({ taskId: newTask.id, title, order })));
    }

    return { previousTask, newTask };
  });
}

const DAY_MS = 24 * 60 * 60 * 1000;
const LOOKAHEAD_DAYS = 62;
const YEARLY_LOOKAHEAD_DAYS = 366;

export async function withNextOccurrence<
  T extends Pick<TaskRow, 'id' | 'dueDate' | 'createdAt' | 'recurringPattern' | 'recurringEndDate'>
>(db: Database, rows: T[], now = new Date()) {
  const recurring = rows.filter((row) => row.recurringPattern);
  if (recurring.length === 0) return rows;

  const ids = recurring.map((row) => row.id);
  const today = toJstDateKey(now);
  const windowStart = getJstDayStart(today);
  const [completions, exceptions] = await Promise.all([
    db
      .select()
      .from(taskCompletions)
      .where(and(inArray(taskCompletions.taskId, ids), gte(taskCompletions.completedDate, today))),
    db.select().from(taskRecurrenceExceptions).where(inArray(taskRecurrenceExceptions.taskId, ids))
  ]);

  const completionMap = new Map(ids.map((id) => [id, new Set<string>()]));
  for (const { taskId, completedDate } of completions)
    completionMap.get(taskId)?.add(completedDate);
  const exceptionsMap = buildExceptionsMap(exceptions);

  return rows.map((row) => {
    if (!row.recurringPattern) return row;

    const days = row.recurringPattern === 'yearly' ? YEARLY_LOOKAHEAD_DAYS : LOOKAHEAD_DAYS;
    const next = resolveRecurringInstances({
      tasks: [row as unknown as Task],
      windowStart,
      windowEnd: new Date(windowStart.getTime() + days * DAY_MS),
      completionMap,
      exceptionsMap
    }).find((instance) => !instance.completed);

    return { ...row, nextDueDate: next?.dueDate ?? null, instanceDate: next?.instanceDate };
  });
}
