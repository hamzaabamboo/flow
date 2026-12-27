import { and, eq, inArray } from 'drizzle-orm';
import { taskRecurrenceExceptions, tasks } from '../../../drizzle/schema';
import type { Database } from '../db';
import { getJstDayEnd, getJstDayStart, toJstDateKey } from '../../shared/utils/timezone';
import type { Task } from '../../shared/types/board';
import { resolveRecurringInstances } from '../utils/recurring';
import { announceTaskChange, touchTask } from '../utils/task-activity';
import { loadCompletions, loadExceptions, OVERDUE_LOOKBACK_DAYS } from './agenda-events';
import { ReminderSyncService } from './reminder-sync';

export interface RescheduleItem {
  taskId: string;
  instanceDate?: string;
  dueDate: string;
}

type TaskRow = typeof tasks.$inferSelect;
type ExceptionValues = { kind: 'skip' | 'move'; movedTo: Date | null; note: string };

const DAY_MS = 24 * 60 * 60 * 1000;

const saveException = (
  db: Database,
  task: TaskRow,
  instanceDate: string,
  values: ExceptionValues
) =>
  db
    .insert(taskRecurrenceExceptions)
    .values({ taskId: task.id, userId: task.userId, instanceDate, ...values })
    .onConflictDoUpdate({
      target: [taskRecurrenceExceptions.taskId, taskRecurrenceExceptions.instanceDate],
      set: { ...values, updatedAt: new Date() }
    });

async function moveInstance(
  db: Database,
  task: TaskRow,
  instanceDate: string,
  dueDate: Date,
  mergeMissed: boolean,
  joinTargetDay: boolean
) {
  const targetDate = toJstDateKey(dueDate);
  const move: ExceptionValues = {
    kind: 'move',
    movedTo: dueDate,
    note: `Moved to ${targetDate}`
  };
  if (!mergeMissed && !joinTargetDay) {
    await saveException(db, task, instanceDate, move);
    return;
  }

  const now = new Date();
  const lookbackStart = new Date(now.getTime() - OVERDUE_LOOKBACK_DAYS * DAY_MS);
  const targetEnd = getJstDayEnd(targetDate);
  const exceptionsMap = await loadExceptions(db, [task.id]);
  const shared = {
    tasks: [task as unknown as Task],
    exceptionsMap,
    completionMap: await loadCompletions(db, [task.id], lookbackStart, targetEnd, exceptionsMap)
  };

  const missed = resolveRecurringInstances({
    ...shared,
    windowStart: lookbackStart,
    windowEnd: getJstDayStart(toJstDateKey(now)),
    mode: 'overdue'
  });
  const alreadyDueThatDay = resolveRecurringInstances({
    ...shared,
    windowStart: getJstDayStart(targetDate),
    windowEnd: targetEnd
  }).some((event) => event.instanceDate !== instanceDate && !event.completed);

  const skip: ExceptionValues = {
    kind: 'skip',
    movedTo: null,
    note: `Carried over to ${targetDate}`
  };
  const older = mergeMissed
    ? missed.map((event) => event.instanceDate!).filter((date) => date < instanceDate)
    : [];
  await Promise.all([
    saveException(db, task, instanceDate, alreadyDueThatDay ? skip : move),
    ...older.map((date) => saveException(db, task, date, skip))
  ]);
}

export async function rescheduleItems(
  db: Database,
  userId: string,
  items: RescheduleItem[],
  mergeMissed: boolean,
  joinTargetDay = mergeMissed
): Promise<number> {
  const rows = await db
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.userId, userId),
        inArray(
          tasks.id,
          items.map((item) => item.taskId)
        )
      )
    );
  const tasksById = new Map(rows.map((row) => [row.id, row]));
  const reminders = new ReminderSyncService(db);

  const results = await Promise.all(
    items.map(async ({ taskId, instanceDate, dueDate }) => {
      const task = tasksById.get(taskId);
      if (!task) return false;

      const target = new Date(dueDate);
      if (task.recurringPattern && instanceDate) {
        await moveInstance(db, task, instanceDate, target, mergeMissed, joinTargetDay);
        await touchTask(db, taskId);
      } else {
        await db
          .update(tasks)
          .set({ dueDate: target, updatedAt: new Date() })
          .where(eq(tasks.id, taskId));
      }

      await reminders.syncReminders({
        userId,
        taskId,
        taskTitle: task.title,
        columnId: task.columnId,
        dueDate: task.recurringPattern ? task.dueDate : target,
        reminderOverride: task.reminderMinutesBefore
      });
      announceTaskChange(userId, taskId, 'updated', task.columnId);
      return true;
    })
  );
  return results.filter(Boolean).length;
}
