import { and, desc, eq, inArray, sql } from 'drizzle-orm';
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
import { isColumnDone } from '../utils/taskCompletion';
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

type NewTask = typeof newTaskBody.static;
type SentSubtask = { title: string; completed?: boolean | null };
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

const normalizeTitle = (title: string) => title.trim().replace(/\s+/g, ' ').toLowerCase();

const saysTheSame = (body: NewTask, task: TaskRow, savedSubtasks: SentSubtask[]) => {
  const pairs: Array<[unknown, unknown]> = [
    [body.dueDate && toDate(body.dueDate)?.getTime(), task.dueDate?.getTime()],
    [
      body.recurringEndDate && normalizeRecurringEndDate(body.recurringEndDate)?.getTime(),
      task.recurringEndDate?.getTime()
    ],
    [body.description, task.description],
    [body.priority, task.priority],
    [body.recurringPattern, task.recurringPattern],
    [body.parentTaskId, task.parentTaskId],
    [body.reminderMinutesBefore, task.reminderMinutesBefore],
    [body.link, task.metadata?.link]
  ];
  const labels = task.labels ?? [];
  const left = [...savedSubtasks];
  const hasSubtask = ({ title, completed }: SentSubtask) => {
    const index = left.findIndex(
      (saved) => saved.title === title && (!completed || Boolean(saved.completed))
    );
    if (index >= 0) left.splice(index, 1);
    return index >= 0;
  };
  return (
    pairs.every(
      ([sent, saved]) => sent === undefined || sent === null || sent === '' || sent === saved
    ) &&
    (body.labels ?? []).every((label) => labels.includes(label)) &&
    (body.subtasks ?? []).every(hasSubtask)
  );
};

async function findSameOpenTask(tx: Transaction, userId: string, columnId: string, body: NewTask) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId}))`);

  const [target] = await tx
    .select({ boardId: boards.id, space: boards.space, columnName: columns.name })
    .from(columns)
    .innerJoin(boards, eq(columns.boardId, boards.id))
    .where(eq(columns.id, columnId));
  if (isColumnDone(target.columnName)) return undefined;

  const place = body.columnId ? eq(boards.id, target.boardId) : eq(boards.space, target.space);
  const rows = await tx
    .select({ task: tasks, columnName: columns.name })
    .from(tasks)
    .innerJoin(columns, eq(tasks.columnId, columns.id))
    .innerJoin(boards, eq(columns.boardId, boards.id))
    .where(
      and(
        eq(tasks.userId, userId),
        place,
        sql`lower(btrim(regexp_replace(${tasks.title}, '\\s+', ' ', 'g'))) = ${normalizeTitle(body.title)}`
      )
    );
  const now = new Date();
  const hasEnded = ({ recurringPattern, recurringEndDate }: TaskRow) =>
    Boolean(recurringPattern && recurringEndDate && recurringEndDate < now);
  const open = rows
    .filter(({ task, columnName }) => !isColumnDone(columnName) && !hasEnded(task))
    .map(({ task }) => task);
  if (open.length === 0) return undefined;

  const items = await tx
    .select()
    .from(subtasks)
    .where(
      inArray(
        subtasks.taskId,
        open.map(({ id }) => id)
      )
    );
  return open.find((task) =>
    saysTheSame(
      body,
      task,
      items.filter(({ taskId }) => taskId === task.id)
    )
  );
}

export async function createTask(
  db: Database,
  userId: string,
  columnId: string,
  body: NewTask,
  reuseSameOpenTask = false
) {
  let same: TaskRow | undefined;
  const newTask = await db.transaction(async (tx) => {
    if (reuseSameOpenTask && !body.id) {
      same = await findSameOpenTask(tx, userId, columnId, body);
      if (same) return undefined;
    }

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

  if (same) return { task: same, repeated: true };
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
