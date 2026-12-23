import { and, desc, eq, ilike } from 'drizzle-orm';
import {
  boards,
  columns,
  taskCompletions,
  taskRecurrenceExceptions,
  tasks
} from '../../../drizzle/schema';
import type { Database } from '../db';
import { getJstDayEnd, toJstDateKey } from '../../shared/utils/timezone';
import { touchBoards } from '../utils/board-activity';
import { conflict } from '../utils/errors';
import { buildExceptionsMap, expandRecurringTasks } from '../utils/recurring';
import { isColumnDone } from '../utils/taskCompletion';
import { wsManager } from '../websocket';
import type { CommandBoard, CommandTarget } from './command-context';
import { completeTask, syncTaskReminders } from './task-completion';
import type { TaskRow } from './task-recurrence';

const OVERDUE_LOOKBACK_MS = 30 * 24 * 60 * 60 * 1000;
const FILLER_WORDS = new Set(['a', 'an', 'the', 'my', 'task']);

export interface TaskMatch {
  task: TaskRow;
  columnName: string;
  boardId: string;
  boardName: string;
}

const normalize = (text: string) => text.trim().toLowerCase();

export const selectMatches = (db: Database) =>
  db
    .select({
      task: tasks,
      columnName: columns.name,
      boardId: boards.id,
      boardName: boards.name
    })
    .from(tasks)
    .innerJoin(columns, eq(tasks.columnId, columns.id))
    .innerJoin(boards, eq(columns.boardId, boards.id));

export async function getTaskMatch(
  db: Database,
  userId: string,
  taskId: string
): Promise<TaskMatch | undefined> {
  const [match] = await selectMatches(db).where(
    and(eq(tasks.id, taskId), eq(tasks.userId, userId))
  );
  return match;
}

export async function findOpenTask(
  db: Database,
  userId: string,
  reference: string
): Promise<TaskMatch | undefined> {
  const words = normalize(reference)
    .split(/\s+/)
    .filter((word) => word && !FILLER_WORDS.has(word));
  if (words.length === 0) return undefined;

  const matches = await selectMatches(db)
    .where(
      and(
        eq(tasks.userId, userId),
        ...words.map((word) => ilike(tasks.title, `%${word.replace(/[\\%_]/g, '\\$&')}%`))
      )
    )
    .orderBy(desc(tasks.updatedAt));

  const open = matches.filter(({ columnName }) => !isColumnDone(columnName));
  return open.find(({ task }) => normalize(task.title) === normalize(reference)) ?? open[0];
}

async function findOpenInstance(db: Database, task: TaskRow): Promise<string | undefined> {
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
  ).findLast(({ completed }) => !completed)?.instanceDate;
}

async function announceChange(db: Database, task: TaskRow, previousColumnId: string) {
  await touchBoards(db, [task.columnId, previousColumnId]);
  wsManager.broadcastToUser(task.userId, {
    type: 'task-update',
    data: { taskId: task.id, columnId: task.columnId, action: 'updated' }
  });
}

export async function completeMatch(db: Database, { task }: TaskMatch): Promise<TaskRow> {
  const instanceDate = task.recurringPattern ? await findOpenInstance(db, task) : undefined;
  if (task.recurringPattern && !instanceDate) {
    throw conflict(`"${task.title}" has nothing left to complete today`);
  }

  const { task: completed } = await completeTask(db, task, true, instanceDate);
  await announceChange(db, completed, task.columnId);
  return completed;
}

export async function moveMatch(
  db: Database,
  { task }: TaskMatch,
  columnId: string
): Promise<TaskRow> {
  const [moved] = await db
    .update(tasks)
    .set({ columnId, updatedAt: new Date() })
    .where(eq(tasks.id, task.id))
    .returning();

  await syncTaskReminders(db, moved);
  await announceChange(db, moved, task.columnId);
  return moved;
}

export function resolveMoveTarget(
  userBoards: CommandBoard[],
  match: TaskMatch,
  destination: string | undefined,
  suggested: CommandTarget | undefined
): CommandTarget | undefined {
  const wanted = normalize(destination ?? suggested?.column.name ?? '');
  const board = userBoards.find(({ id }) => id === match.boardId);
  const column = board?.columns.find(({ name }) => normalize(name) === wanted);

  return board && column ? { board, column } : suggested;
}
