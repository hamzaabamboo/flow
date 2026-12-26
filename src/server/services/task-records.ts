import { and, desc, eq } from 'drizzle-orm';
import {
  boards,
  columns,
  pomodoroActiveState,
  pomodoroSessions,
  subtasks,
  tasks
} from '../../../drizzle/schema';
import type { Database } from '../db';
import type { newTaskBody, subtasksSchema } from '../routes/task-bodies';
import { parseCaptureDate } from '../utils/capture';
import { badRequest, conflict } from '../utils/errors';
import { normalizeRecurringEndDate } from '../utils/task-dates';
import { pickCaptureColumn, sortColumns } from '../../shared/utils/captureColumn';
import type { TaskRow } from './task-recurrence';

export function toDate(value?: string | null): Date | null {
  if (!value) return null;
  const date = parseCaptureDate(value);
  if (!date) throw badRequest('Invalid date');
  return date;
}

export const toSubtaskRows = (taskId: string, items: typeof subtasksSchema.static) =>
  items.map((item, index) => ({
    taskId,
    title: item.title,
    completed: item.completed ?? false,
    order: item.order ?? index
  }));

export async function findDefaultColumnId(
  db: Database,
  userId: string,
  space?: 'work' | 'personal'
) {
  const [board] = await db
    .select()
    .from(boards)
    .where(and(eq(boards.userId, userId), space ? eq(boards.space, space) : undefined))
    .orderBy(desc(boards.updatedAt))
    .limit(1);
  if (!board) throw badRequest('Create a board first.');

  const columnOrder = board.columnOrder as string[];
  const boardColumns = await db.select().from(columns).where(eq(columns.boardId, board.id));
  const column = pickCaptureColumn(sortColumns(boardColumns, columnOrder));
  if (column) return column.id;

  const [created] = await db
    .insert(columns)
    .values({ boardId: board.id, name: 'To Do', taskOrder: [] })
    .returning();
  await db
    .update(boards)
    .set({ columnOrder: [...columnOrder, created.id] })
    .where(eq(boards.id, board.id));
  return created.id;
}

export async function createTask(
  db: Database,
  userId: string,
  columnId: string,
  body: typeof newTaskBody.static
) {
  const newTask = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(tasks)
      .values({
        id: body.id,
        columnId,
        userId,
        title: body.title,
        description: body.description,
        priority: body.priority,
        dueDate: toDate(body.dueDate),
        labels: body.labels || [],
        recurringPattern: body.recurringPattern || null,
        recurringEndDate: normalizeRecurringEndDate(body.recurringEndDate),
        parentTaskId: body.parentTaskId,
        reminderMinutesBefore: body.reminderMinutesBefore,
        metadata: body.link ? { link: body.link } : {}
      })
      .onConflictDoNothing()
      .returning();

    if (created && body.subtasks?.length) {
      await tx.insert(subtasks).values(toSubtaskRows(created.id, body.subtasks));
    }

    return created;
  });

  if (!newTask) {
    const [saved] = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, body.id!), eq(tasks.userId, userId)));
    if (!saved) throw conflict('This ID is already in use');
    return { task: saved, repeated: true };
  }

  return { task: newTask, repeated: false };
}

export async function deleteTask(db: Database, task: TaskRow) {
  const [deleted] = await db.transaction(async (tx) => {
    await tx
      .update(pomodoroSessions)
      .set({ taskId: null })
      .where(and(eq(pomodoroSessions.taskId, task.id), eq(pomodoroSessions.userId, task.userId)));

    await tx
      .update(pomodoroActiveState)
      .set({ taskId: null })
      .where(
        and(eq(pomodoroActiveState.taskId, task.id), eq(pomodoroActiveState.userId, task.userId))
      );

    await tx.update(columns).set({ updatedAt: new Date() }).where(eq(columns.id, task.columnId));

    return tx
      .delete(tasks)
      .where(and(eq(tasks.id, task.id), eq(tasks.userId, task.userId)))
      .returning();
  });

  return deleted;
}
