import { eq, inArray } from 'drizzle-orm';
import { boards, columns, tasks } from '../../../drizzle/schema';
import type { Database } from '../db';

type Writer = Pick<Database, 'select' | 'update'>;

export async function touchBoards(db: Writer, columnIds: string[]) {
  if (columnIds.length === 0) return;

  const owners = db
    .select({ id: columns.boardId })
    .from(columns)
    .where(inArray(columns.id, columnIds));
  await db.update(boards).set({ updatedAt: new Date() }).where(inArray(boards.id, owners));
}

export async function touchBoardOfTask(db: Writer, taskId: string) {
  const [task] = await db
    .select({ columnId: tasks.columnId })
    .from(tasks)
    .where(eq(tasks.id, taskId));
  if (task) await touchBoards(db, [task.columnId]);
}
