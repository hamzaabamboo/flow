import { t } from 'elysia';
import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { boards, columns, subtasks, tasks } from '../../../drizzle/schema';
import type { Database } from '../db';
import { badRequest } from '../utils/errors';
import { matchesWords } from '../utils/text-search';
import { afterCursor, encodeCursor, pageOrder } from '../utils/task-page';
import { getTaskCompletionState } from '../utils/taskCompletion';
import { withNextOccurrence } from './task-recurrence';

export function withCompletionState<
  T extends { columnName?: string | null; completed?: boolean | null }
>(task: T) {
  const completed = getTaskCompletionState(task);
  return {
    ...task,
    completed,
    completionState: completed ? 'completed' : 'active'
  };
}

export const taskFields = {
  id: tasks.id,
  title: tasks.title,
  description: tasks.description,
  dueDate: tasks.dueDate,
  priority: tasks.priority,
  columnId: tasks.columnId,
  labels: tasks.labels,
  recurringPattern: tasks.recurringPattern,
  recurringEndDate: tasks.recurringEndDate,
  parentTaskId: tasks.parentTaskId,
  reminderMinutesBefore: tasks.reminderMinutesBefore,
  noteId: tasks.noteId,
  metadata: tasks.metadata,
  completedAt: tasks.completedAt,
  createdAt: tasks.createdAt,
  updatedAt: tasks.updatedAt,
  columnName: columns.name,
  boardName: boards.name,
  boardId: boards.id,
  boardSpace: boards.space
};

export async function withSubtasks<T extends { id: string }>(db: Database, rows: T[]) {
  const found = rows.length
    ? await db
        .select()
        .from(subtasks)
        .where(
          inArray(
            subtasks.taskId,
            rows.map((row) => row.id)
          )
        )
        .orderBy(asc(subtasks.order))
    : [];

  const byTask = new Map<string, typeof found>();
  for (const subtask of found) {
    byTask.set(subtask.taskId, [...(byTask.get(subtask.taskId) ?? []), subtask]);
  }
  return rows.map((row) => ({ ...row, subtasks: byTask.get(row.id) ?? [] }));
}

export const taskListQuery = t.Object({
  space: t.Optional(t.String()),
  boardId: t.Optional(t.String()),
  search: t.Optional(t.String()),
  priority: t.Optional(t.String()),
  label: t.Optional(t.String()),
  dueBefore: t.Optional(t.String()),
  dueAfter: t.Optional(t.String()),
  updatedSince: t.Optional(t.String()),
  completedSince: t.Optional(t.String()),
  completed: t.Optional(t.String()),
  sortBy: t.Optional(t.String()),
  sortOrder: t.Optional(t.String()),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 200, multipleOf: 1 })),
  cursor: t.Optional(t.String())
});

export async function listTasks(db: Database, userId: string, query: typeof taskListQuery.static) {
  // Build where conditions
  const conditions = [eq(tasks.userId, userId)];

  // Space filter
  if (query.space && query.space !== 'all') {
    conditions.push(eq(boards.space, query.space as 'work' | 'personal'));
  }

  if (query.boardId) {
    conditions.push(eq(boards.id, query.boardId));
  }

  // Search filter
  if (query.search) {
    const found = matchesWords(query.search, [tasks.title, tasks.description]);
    if (found) conditions.push(found);
  }

  // Priority filter
  if (query.priority) {
    conditions.push(eq(tasks.priority, query.priority));
  }

  // Label filter
  if (query.label) {
    conditions.push(sql`${tasks.labels}::jsonb @> ${JSON.stringify([query.label])}::jsonb`);
  }

  // Due date filter
  if (query.dueBefore) {
    conditions.push(lte(tasks.dueDate, new Date(query.dueBefore)));
  }
  if (query.dueAfter) {
    conditions.push(gte(tasks.dueDate, new Date(query.dueAfter)));
  }

  // Change filters
  if (query.updatedSince) {
    conditions.push(gte(tasks.updatedAt, new Date(query.updatedSince)));
  }
  if (query.completedSince) {
    conditions.push(gte(tasks.completedAt, new Date(query.completedSince)));
  }

  const { limit, cursor } = query;
  const ascending = query.sortOrder === 'asc';
  if (cursor && !limit) throw badRequest('cursor needs limit');
  if (limit && query.sortBy && query.sortBy !== 'updatedAt') {
    throw badRequest('limit only works with sortBy=updatedAt');
  }
  if (cursor) conditions.push(afterCursor(cursor, ascending)!);

  // Build order by
  let orderByClause;
  switch (query.sortBy) {
    case 'priority':
      orderByClause = [
        sql`CASE
          WHEN ${tasks.priority} = 'urgent' THEN 1
          WHEN ${tasks.priority} = 'high' THEN 2
          WHEN ${tasks.priority} = 'medium' THEN 3
          WHEN ${tasks.priority} = 'low' THEN 4
          ELSE 5
        END`,
        tasks.createdAt
      ];
      break;
    case 'dueDate':
      orderByClause = [tasks.dueDate, tasks.createdAt];
      break;
    case 'createdAt':
      orderByClause = query.sortOrder === 'asc' ? [asc(tasks.createdAt)] : [desc(tasks.createdAt)];
      break;
    case 'updatedAt':
    default:
      orderByClause = query.sortOrder === 'asc' ? [asc(tasks.updatedAt)] : [desc(tasks.updatedAt)];
      break;
  }

  const listQuery = db
    .select(taskFields)
    .from(tasks)
    .leftJoin(columns, eq(tasks.columnId, columns.id))
    .leftJoin(boards, eq(columns.boardId, boards.id))
    .where(and(...conditions))
    .orderBy(...(limit ? pageOrder(ascending) : orderByClause));
  const found = await (limit ? listQuery.limit(limit + 1) : listQuery);
  const rows = limit ? found.slice(0, limit) : found;

  const userTasks = (await withSubtasks(db, await withNextOccurrence(db, rows))).map((task) =>
    withCompletionState({ ...task, link: task.metadata?.link })
  );

  const listed =
    query.completed === 'true' || query.completed === 'false'
      ? userTasks.filter((task) => task.completed === (query.completed === 'true'))
      : userTasks;
  if (!limit) return listed;

  const nextCursor = found.length > limit ? encodeCursor(rows[limit - 1]) : null;
  // Only callers that send limit get a page, so the client type stays a plain list
  return { tasks: listed, nextCursor } as never;
}
