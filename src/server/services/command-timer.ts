import { eq } from 'drizzle-orm';
import { pomodoroActiveState } from '../../../drizzle/schema';
import type { Database } from '../db';
import { wsManager } from '../websocket';

const FOCUS_SECONDS = 25 * 60;

export async function setTimerRunning(db: Database, userId: string, isRunning: boolean) {
  const [current] = await db
    .select()
    .from(pomodoroActiveState)
    .where(eq(pomodoroActiveState.userId, userId));
  if ((current?.isRunning ?? false) === isRunning) return current ?? null;

  const now = new Date();
  const elapsed =
    current?.isRunning && current.startTime
      ? Math.floor((now.getTime() - current.startTime.getTime()) / 1000)
      : 0;
  const duration = current?.duration ?? FOCUS_SECONDS;
  const values = {
    userId,
    type: current?.type ?? 'work',
    duration,
    timeLeft: Math.max(0, (current?.timeLeft || duration) - elapsed),
    isRunning,
    startTime: isRunning ? now : null,
    completedSessions: current?.completedSessions ?? 0,
    taskId: current?.taskId ?? null,
    taskTitle: current?.taskTitle ?? null,
    updatedAt: now
  };

  const [state] = await db
    .insert(pomodoroActiveState)
    .values(values)
    .onConflictDoUpdate({ target: pomodoroActiveState.userId, set: values })
    .returning();

  wsManager.broadcastToUser(userId, {
    type: 'pomodoro-state',
    data: { event: isRunning ? 'started' : 'paused', state }
  });
  return state;
}
