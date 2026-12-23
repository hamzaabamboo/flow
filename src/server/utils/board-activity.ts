import { eq, inArray } from 'drizzle-orm';
import { boards, columns, tasks } from '../../../drizzle/schema';
import type { Database } from '../db';
import { wsManager } from '../websocket';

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

export async function announceTaskChange(
  db: Writer,
  userId: string,
  taskId: string,
  action: 'created' | 'updated' | 'deleted',
  columnIds: string[]
) {
  await touchBoards(db, columnIds);
  wsManager.broadcastToUser(userId, {
    type: 'task-update',
    data: { taskId, columnId: columnIds[0], action }
  });
}
