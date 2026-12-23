import { eq } from 'drizzle-orm';
import { tasks } from '../../../drizzle/schema';
import type { Database } from '../db';
import { wsManager } from '../websocket';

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
