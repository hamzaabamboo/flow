import { and, eq, gte, lte } from 'drizzle-orm';
import { boards, columns, taskCompletions, tasks } from '../../../drizzle/schema';
import type { Database } from '../db';
import { getJstDayEnd, getJstDayStart, toJstDateKey } from '../../shared/utils/timezone';

export interface CompletionRange {
  userId: string;
  space: 'all' | 'work' | 'personal';
  startDate: string;
  endDate: string;
}

interface CompletedTask {
  id: string;
  title: string;
  priority: string | null;
  completedAt: Date | null;
}

export async function loadCompletionsByDay(
  db: Database,
  { userId, space, startDate, endDate }: CompletionRange
) {
  const inSpace = space === 'all' ? undefined : eq(boards.space, space);
  const from = getJstDayStart(startDate);
  const until = getJstDayEnd(endDate);
  const taskFields = { id: tasks.id, title: tasks.title, priority: tasks.priority };

  const [finishedTasks, finishedRepeats] = await Promise.all([
    db
      .select({ ...taskFields, completedAt: tasks.completedAt })
      .from(tasks)
      .innerJoin(columns, eq(tasks.columnId, columns.id))
      .innerJoin(boards, eq(columns.boardId, boards.id))
      .where(
        and(
          eq(tasks.userId, userId),
          inSpace,
          gte(tasks.completedAt, from),
          lte(tasks.completedAt, until)
        )
      ),
    db
      .select({ ...taskFields, completedAt: taskCompletions.completedAt })
      .from(taskCompletions)
      .innerJoin(tasks, eq(taskCompletions.taskId, tasks.id))
      .innerJoin(columns, eq(tasks.columnId, columns.id))
      .innerJoin(boards, eq(columns.boardId, boards.id))
      .where(
        and(
          eq(taskCompletions.userId, userId),
          inSpace,
          gte(taskCompletions.completedAt, from),
          lte(taskCompletions.completedAt, until)
        )
      )
  ]);

  const byDay = new Map<string, CompletedTask[]>();
  for (const task of [...finishedTasks, ...finishedRepeats]) {
    if (!task.completedAt) continue;
    const date = toJstDateKey(task.completedAt);
    byDay.set(date, [...(byDay.get(date) ?? []), task]);
  }

  return [...byDay]
    .map(([date, dayTasks]) => ({ date, count: dayTasks.length, tasks: dayTasks }))
    .toSorted((a, b) => a.date.localeCompare(b.date));
}
