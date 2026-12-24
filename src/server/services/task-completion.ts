import { eq } from 'drizzle-orm';
import { columns, tasks } from '../../../drizzle/schema';
import type { Database } from '../db';
import { conflict } from '../utils/errors';
import { touchTask } from '../utils/task-activity';
import { normalizeCompletionDate } from '../utils/task-dates';
import { isColumnDone, resolveCompletionColumnId } from '../utils/taskCompletion';
import { ReminderSyncService } from './reminder-sync';
import { setInstanceCompletion, type TaskRow } from './task-recurrence';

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

export async function completeTask(
  db: Database,
  task: TaskRow,
  completed: boolean,
  instanceDate?: string
): Promise<{ task: TaskRow; instanceDate?: string }> {
  if (task.recurringPattern) {
    const date = normalizeCompletionDate(instanceDate);
    await setInstanceCompletion(db, task, date, completed);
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
