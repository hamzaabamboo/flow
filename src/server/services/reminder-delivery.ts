import { and, asc, eq, inArray, lte } from 'drizzle-orm';
import { reminders } from '../../../drizzle/schema';
import type { Database } from '../db';
import { HamBotIntegration } from '../integrations/hambot';
import { logger } from '../logger';
import { wsManager } from '../websocket';
import { AUTO_REMINDER_PREFIX, describeDue, isTaskClosed, planReminders } from './reminder-plan';
import { loadReminderTask, loadSeriesState } from './reminder-sync';

type ReminderRow = typeof reminders.$inferSelect;

const MINUTE_MS = 60 * 1000;
const LATE_AFTER_MS = 5 * MINUTE_MS;
const GIVE_UP_AFTER_MS = 24 * 60 * MINUTE_MS;

const shownInApp = new Set<string>();

const isAutoReminder = (reminder: ReminderRow) =>
  Boolean(reminder.taskId) && reminder.message.startsWith(AUTO_REMINDER_PREFIX);

const describeLate = (dueDate: Date, title: string, now: Date) => {
  const minutesLeft = Math.round((dueDate.getTime() - now.getTime()) / MINUTE_MS);
  if (minutesLeft >= 0) return describeDue(minutesLeft, title);
  const time = dueDate.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Tokyo'
  });
  return `Task was due at ${time}: ${title}`;
};

async function composeTaskReminder(db: Database, reminder: ReminderRow, now: Date) {
  const task = await loadReminderTask(db, reminder.taskId!);
  if (!task || isTaskClosed(task)) return null;

  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  const link = task.column?.board && `${frontendUrl}/board/${task.column.board.id}?task=${task.id}`;
  if (!isAutoReminder(reminder)) return { message: reminder.message, link };

  const justBefore = new Date(reminder.reminderTime.getTime() - 1);
  const state = await loadSeriesState(db, [task], justBefore);
  const planned = planReminders(task, state, justBefore).find(
    ({ reminderTime }) => reminderTime.getTime() === reminder.reminderTime.getTime()
  );
  if (!planned) return null;

  const isLate = now.getTime() - reminder.reminderTime.getTime() > LATE_AFTER_MS;
  const keepsMeaning = !isLate || /^Task due (today|tomorrow)/.test(planned.message);
  return {
    message: keepsMeaning ? planned.message : describeLate(planned.dueDate, task.title, now),
    link
  };
}

async function deliver(db: Database, hambot: HamBotIntegration, reminder: ReminderRow, now: Date) {
  if (now.getTime() - reminder.reminderTime.getTime() > GIVE_UP_AFTER_MS) {
    logger.warn(`Dropping reminder ${reminder.id}: it is too late to be useful`);
    return true;
  }

  const content = reminder.taskId
    ? await composeTaskReminder(db, reminder, now)
    : { message: reminder.message, link: null };
  if (!content) return true;

  if (!shownInApp.has(reminder.id)) {
    wsManager.sendReminder(reminder.userId, content.message, content.link);
    shownInApp.add(reminder.id);
  }
  if (!hambot.isConfigured()) return true;
  return hambot.sendReminder(reminder.userId, content.message, content.link);
}

/**
 * Send what is due. A reminder HamBot did not accept stays unsent and is tried again next time.
 */
export async function deliverDueReminders(db: Database, now: Date = new Date()): Promise<void> {
  const due = await db
    .select()
    .from(reminders)
    .where(and(eq(reminders.sent, false), lte(reminders.reminderTime, now)))
    .orderBy(asc(reminders.reminderTime));
  if (!due.length) return;

  const latest = new Map(
    due.map((reminder) => [isAutoReminder(reminder) ? reminder.taskId! : reminder.id, reminder])
  );
  const chosen = new Set(latest.values());
  const hambot = new HamBotIntegration(db);

  const settled = await Promise.all(
    due.map(async (reminder) => {
      if (!chosen.has(reminder)) return true;
      try {
        return await deliver(db, hambot, reminder, now);
      } catch (error) {
        logger.error(error, `Failed to send reminder ${reminder.id}`);
        return false;
      }
    })
  );

  const settledIds = due.filter((_, index) => settled[index]).map(({ id }) => id);
  if (!settledIds.length) return;
  await db.update(reminders).set({ sent: true }).where(inArray(reminders.id, settledIds));
  settledIds.forEach((id) => shownInApp.delete(id));
}
