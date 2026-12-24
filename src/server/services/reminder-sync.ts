import { and, eq, gt, gte, inArray, isNotNull, isNull, like, lte, or } from 'drizzle-orm';
import { reminders, tasks } from '../../../drizzle/schema';
import type { Database } from '../db';
import { logger } from '../logger';
import { loadCompletions, loadExceptions } from './agenda-events';
import {
  AUTO_REMINDER_PREFIX,
  planReminders,
  SERIES_HORIZON_MS,
  type PlannedReminder,
  type ReminderTask
} from './reminder-plan';

interface ReminderSyncOptions {
  userId: string;
  taskId: string;
  taskTitle: string;
  columnId: string;
  dueDate: Date | null;
  reminderOverride?: number | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const withBoard = { column: { with: { board: true } } } as const;

const reminderKey = ({ taskId, reminderTime }: { taskId: string | null; reminderTime: Date }) =>
  `${taskId}|${reminderTime.getTime()}`;

export const loadReminderTask = (db: Database, taskId: string): Promise<ReminderTask | undefined> =>
  db.query.tasks.findFirst({ where: eq(tasks.id, taskId), with: withBoard });

export async function loadSeriesState(db: Database, taskList: ReminderTask[], now: Date) {
  const ids = taskList.filter((task) => task.recurringPattern).map((task) => task.id);
  const exceptionsMap = await loadExceptions(db, ids);
  const completionMap = await loadCompletions(
    db,
    ids,
    new Date(now.getTime() - DAY_MS),
    new Date(now.getTime() + SERIES_HORIZON_MS),
    exceptionsMap
  );
  return { exceptionsMap, completionMap };
}

async function savePlan(db: Database, taskIds: string[], planned: PlannedReminder[], now: Date) {
  if (!taskIds.length) return;

  const existing = await db
    .select()
    .from(reminders)
    .where(
      and(
        inArray(reminders.taskId, taskIds),
        gt(reminders.reminderTime, now),
        like(reminders.message, `${AUTO_REMINDER_PREFIX}%`)
      )
    );
  const wanted = new Map(planned.map((reminder) => [reminderKey(reminder), reminder.message]));
  const isCurrent = (row: (typeof existing)[number]) =>
    row.sent || wanted.get(reminderKey(row)) === row.message;

  const kept = new Set(existing.filter(isCurrent).map(reminderKey));
  const staleIds = existing.filter((row) => !isCurrent(row)).map((row) => row.id);
  const missing = planned.filter((reminder) => !kept.has(reminderKey(reminder)));

  if (staleIds.length) await db.delete(reminders).where(inArray(reminders.id, staleIds));
  if (missing.length) {
    await db.insert(reminders).values(
      missing.map(({ userId, taskId, reminderTime, message }) => ({
        userId,
        taskId,
        reminderTime,
        message
      }))
    );
  }
}

export class ReminderSyncService {
  constructor(private db: Database) {}

  /**
   * Bring the upcoming reminders of one task in line with its saved state. The task is saved by now
   * and the hourly job plans it again, so an error here must not make a client repeat the change.
   */
  async syncReminders({ taskId }: ReminderSyncOptions): Promise<void> {
    try {
      const now = new Date();
      const task = await loadReminderTask(this.db, taskId);
      const planned = task
        ? planReminders(task, await loadSeriesState(this.db, [task], now), now)
        : [];
      await savePlan(this.db, [taskId], planned, now);
    } catch (error) {
      logger.error(error, `Failed to sync reminders for task ${taskId}`);
    }
  }

  /**
   * Schedule repeating tasks and tasks due soon, including those saved without reminders
   */
  async syncUpcomingReminders(now: Date = new Date()): Promise<void> {
    const yesterday = new Date(now.getTime() - DAY_MS);
    const upcoming: ReminderTask[] = await this.db.query.tasks.findMany({
      where: or(
        and(
          isNotNull(tasks.recurringPattern),
          or(isNull(tasks.recurringEndDate), gte(tasks.recurringEndDate, yesterday))
        ),
        and(
          isNull(tasks.recurringPattern),
          gte(tasks.dueDate, yesterday),
          lte(tasks.dueDate, new Date(now.getTime() + SERIES_HORIZON_MS))
        )
      ),
      with: withBoard
    });
    const state = await loadSeriesState(this.db, upcoming, now);
    const planned = upcoming.flatMap((task) => planReminders(task, state, now));
    await savePlan(
      this.db,
      upcoming.map((task) => task.id),
      planned,
      now
    );
  }
}
