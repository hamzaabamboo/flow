import { and, eq } from 'drizzle-orm';
import { taskCompletions, taskRecurrenceExceptions, tasks } from '../../../drizzle/schema';
import type { Database } from '../db';
import { createJstDate } from '../../shared/utils/timezone';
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
  const [year, month, day] = effectiveDate.split('-').map(Number);
  const dayBefore = new Date(Date.UTC(year, month - 1, day - 1));
  const oldEndDate = createJstDate(
    dayBefore.getUTCFullYear(),
    dayBefore.getUTCMonth() + 1,
    dayBefore.getUTCDate(),
    23,
    59,
    59
  );

  return db.transaction(async (tx) => {
    const [previousTask] = await tx
      .update(tasks)
      .set({ recurringEndDate: oldEndDate, updatedAt: new Date() })
      .where(eq(tasks.id, task.id))
      .returning();

    const [newTask] = await tx
      .insert(tasks)
      .values({
        columnId: task.columnId,
        userId: task.userId,
        title: split.title ?? task.title,
        description: split.description ?? task.description,
        dueDate: resolveInstanceDate(split.newDueDate ?? effectiveDate, task.dueDate),
        priority: task.priority,
        labels: task.labels ?? [],
        recurringPattern: split.newPattern ?? task.recurringPattern,
        recurringEndDate: normalizeRecurringEndDate(split.newEndDate),
        parentTaskId: task.id,
        reminderMinutesBefore: task.reminderMinutesBefore,
        metadata: task.metadata ?? {}
      })
      .returning();

    return { previousTask, newTask };
  });
}
