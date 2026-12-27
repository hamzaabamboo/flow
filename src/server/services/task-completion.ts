import { eq } from 'drizzle-orm';
import { columns, taskCompletions, taskRecurrenceExceptions, tasks } from '../../../drizzle/schema';
import type { Database } from '../db';
import { getJstDayEnd, toJstDateKey } from '../../shared/utils/timezone';
import { conflict } from '../utils/errors';
import { buildExceptionsMap, expandRecurringTasks } from '../utils/recurring';
import { touchTask } from '../utils/task-activity';
import { normalizeCompletionDate } from '../utils/task-dates';
import { isColumnDone, resolveCompletionColumnId } from '../utils/taskCompletion';
import { ReminderSyncService } from './reminder-sync';
import { setInstanceCompletion, type TaskRow } from './task-recurrence';

const OVERDUE_LOOKBACK_MS = 30 * 24 * 60 * 60 * 1000;

export const syncTaskReminders = (db: Database, task: TaskRow) =>
  new ReminderSyncService(db).syncReminders({
    userId: task.userId,
    taskId: task.id,
    taskTitle: task.title,
    columnId: task.columnId,
    dueDate: task.dueDate,
    reminderOverride: task.reminderMinutesBefore
  });

export async function findCompletionColumnId(db: Database, columnId: string, completed: boolean) {
  const [current] = await db.select().from(columns).where(eq(columns.id, columnId));
  if (!current || isColumnDone(current.name) === completed) return columnId;

  const boardColumns = await db
    .select({ id: columns.id, name: columns.name })
    .from(columns)
    .where(eq(columns.boardId, current.boardId));

  const targetId = resolveCompletionColumnId(boardColumns, completed, columnId);
  if (targetId === columnId) {
    throw conflict(
      completed
        ? 'This board has no Done column. Add a column named Done first.'
        : 'This board has no open column to move the task to.'
    );
  }
  return targetId;
}

async function listInstances(db: Database, task: TaskRow) {
  const [completions, exceptions] = await Promise.all([
    db.select().from(taskCompletions).where(eq(taskCompletions.taskId, task.id)),
    db.select().from(taskRecurrenceExceptions).where(eq(taskRecurrenceExceptions.taskId, task.id))
  ]);
  const now = new Date();

  return expandRecurringTasks(
    [
      {
        id: task.id,
        title: task.title,
        columnId: task.columnId,
        dueDate: task.dueDate?.toISOString(),
        createdAt: task.createdAt.toISOString(),
        recurringPattern: task.recurringPattern ?? undefined,
        recurringEndDate: task.recurringEndDate?.toISOString()
      }
    ],
    new Date(now.getTime() - OVERDUE_LOOKBACK_MS),
    getJstDayEnd(toJstDateKey(now)),
    new Map([[task.id, new Set(completions.map(({ completedDate }) => completedDate))]]),
    buildExceptionsMap(exceptions)
  );
}

export async function findOpenInstance(db: Database, task: TaskRow): Promise<string | undefined> {
  return (await listInstances(db, task)).findLast(({ completed }) => !completed)?.instanceDate;
}

export async function findInstanceDate(db: Database, task: TaskRow, instanceDate?: string) {
  if (instanceDate) return normalizeCompletionDate(instanceDate);
  const latest = (await listInstances(db, task)).at(-1)?.instanceDate;
  if (!latest) throw conflict(`"${task.title}" has no date to finish yet`);
  return latest;
}

export async function completeInstance(
  db: Database,
  task: TaskRow,
  completed: boolean,
  instanceDate?: string
): Promise<string> {
  const date = await findInstanceDate(db, task, instanceDate);
  await setInstanceCompletion(db, task, date, completed);
  return date;
}

export async function isDoneColumn(db: Database, columnId: string): Promise<boolean> {
  const [column] = await db
    .select({ name: columns.name })
    .from(columns)
    .where(eq(columns.id, columnId));
  return Boolean(column && isColumnDone(column.name));
}

export async function completeTask(
  db: Database,
  task: TaskRow,
  completed: boolean,
  instanceDate?: string
): Promise<{ task: TaskRow; instanceDate?: string }> {
  if (task.recurringPattern) {
    const date = await completeInstance(db, task, completed, instanceDate);
    await touchTask(db, task.id);
    return { task, instanceDate: date };
  }

  const columnId = await findCompletionColumnId(db, task.columnId, completed);
  if (columnId === task.columnId) return { task };

  const [updated] = await db
    .update(tasks)
    .set({ columnId, updatedAt: new Date() })
    .where(eq(tasks.id, task.id))
    .returning();

  await syncTaskReminders(db, updated);
  return { task: updated };
}
