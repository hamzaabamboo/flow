import { and, eq, sql } from 'drizzle-orm';
import { tasks } from '../../../drizzle/schema';
import type { Database } from '../db';
import { wsManager } from '../websocket';
import { conflict } from './errors';

export async function claimUnchanged(db: Pick<Database, 'update'>, taskId: string, readAt: Date) {
  const claimed = await db
    .update(tasks)
    .set({ updatedAt: new Date() })
    .where(
      and(
        eq(tasks.id, taskId),
        sql`date_trunc('milliseconds', ${tasks.updatedAt}) = ${readAt.toISOString()}::timestamp`
      )
    )
    .returning({ id: tasks.id });
  if (claimed.length === 0) {
    throw conflict(
      'This task changed after you read it. Read it again and send only the fields you want to change.'
    );
  }
}

export async function touchTask(db: Pick<Database, 'update'>, taskId: string) {
  await db.update(tasks).set({ updatedAt: new Date() }).where(eq(tasks.id, taskId));
}

export function announceTaskChange(
  userId: string,
  taskId: string,
  action: 'created' | 'updated' | 'deleted',
  columnId: string
) {
  wsManager.broadcastToUser(userId, { type: 'task-update', data: { taskId, columnId, action } });
}
