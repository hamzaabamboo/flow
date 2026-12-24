import { Elysia } from 'elysia';
import { cron } from '@elysiajs/cron';
import { and, eq, lte } from 'drizzle-orm';
import { reminders, users } from '../../drizzle/schema';
import { MORNING_SUMMARY_HOUR_UTC, EVENING_SUMMARY_HOUR_UTC } from '../shared/constants';
import { db as database, type Database } from './db';
import { HamBotIntegration } from './integrations/hambot';
import { SummaryService } from './services/summary-service';
import { HabitReminderService } from './services/habit-reminder-service';
import { deliverDueReminders } from './services/reminder-delivery';
import { ReminderSyncService } from './services/reminder-sync';
import { logger } from './logger';

const KEEP_SENT_REMINDERS_MS = 30 * 24 * 60 * 60 * 1000;

export async function sendDailySummary(
  userId: string,
  type: 'morning' | 'evening',
  spaces: ('work' | 'personal')[],
  db: Database
): Promise<{ success: boolean; summary: string; sent: boolean }> {
  const hambot = new HamBotIntegration(db);
  const summaryService = new SummaryService(db);

  // Generate summary
  const summary =
    type === 'morning'
      ? await summaryService.generateMorningSummary(userId, spaces)
      : await summaryService.generateEveningSummary(userId, spaces);

  // Send via HamBot if configured
  let sent = false;
  if (hambot.isConfigured()) {
    sent = await hambot.sendSummary(userId, summary);
  }

  return {
    success: true,
    summary,
    sent
  };
}

async function sendDailySummaries(type: 'morning' | 'evening') {
  const hambot = new HamBotIntegration(database);

  if (!hambot.isConfigured()) {
    logger.warn('HamBot not configured, skipping daily summaries');
    return;
  }

  // Query users who opted in for this summary type
  const settingKey = type === 'evening' ? 'eveningSummaryEnabled' : 'morningSummaryEnabled';
  const allUsers = await database.select().from(users);
  const optedInUsers = allUsers.filter((user) => user.settings?.[settingKey] === true);

  logger.info(`Sending ${type} summaries to ${optedInUsers.length} opted-in users`);

  await Promise.all(
    optedInUsers.map(async (user) => {
      try {
        const spaces = user.settings?.summarySpaces || ['work', 'personal'];
        await sendDailySummary(user.id, type, spaces, database);
        logger.info(`Sent ${type} summary to user ${user.id} for spaces: ${spaces.join(', ')}`);
      } catch (error) {
        logger.error(error, `Failed to send ${type} summary to user ${user.id}`);
      }
    })
  );
}

// An error that leaves a cron callback is an unhandled rejection, which stops the server
export const runSafely = async (name: string, job: () => Promise<unknown>) => {
  try {
    await job();
  } catch (error) {
    logger.error(error, `Scheduled job failed: ${name}`);
  }
};

const scheduled = <Name extends string>(name: Name, pattern: string, job: () => Promise<unknown>) =>
  cron({ name, pattern, timezone: 'UTC', protect: true, run: () => runSafely(name, job) });

export const cronJobs = new Elysia()
  .decorate('db', database)
  .use(scheduled('reminder-sender', '* * * * *', () => deliverDueReminders(database)))
  // Morning summary - 10:00 JST
  .use(
    scheduled('morning-summary', `0 ${MORNING_SUMMARY_HOUR_UTC} * * *`, () =>
      sendDailySummaries('morning')
    )
  )
  // Evening summary - 22:00 JST
  .use(
    scheduled('evening-summary', `0 ${EVENING_SUMMARY_HOUR_UTC} * * *`, () =>
      sendDailySummaries('evening')
    )
  )
  // Hourly, so habits and repeating tasks added during the day still get today's reminders
  .use(
    scheduled('create-habit-reminders', '0 * * * *', () =>
      new HabitReminderService(database).createDailyReminders()
    )
  )
  .use(
    scheduled('create-task-reminders', '5 * * * *', () =>
      new ReminderSyncService(database).syncUpcomingReminders()
    )
  )
  .use(
    scheduled('cleanup-old-reminders', '0 2 * * *', () =>
      database
        .delete(reminders)
        .where(
          and(
            eq(reminders.sent, true),
            lte(reminders.reminderTime, new Date(Date.now() - KEEP_SENT_REMINDERS_MS))
          )
        )
    )
  );

// Export for backwards compatibility
export const reminderCron = cronJobs;
