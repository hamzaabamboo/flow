import { eq, getTableColumns } from 'drizzle-orm';
import {
  boards,
  columns,
  externalCalendars,
  habitLogs,
  habits,
  inboxItems,
  pomodoroSessions,
  reminders,
  subtasks,
  taskCompletions,
  taskRecurrenceExceptions,
  tasks,
  users
} from '../../../drizzle/schema';
import type { Database } from '../db';

const withoutCredentials = (address: string) => {
  if (!URL.canParse(address)) return undefined;
  const { origin, pathname } = new URL(address);
  return `${origin}${pathname}`;
};

async function loadSettings(db: Database, userId: string) {
  const [user] = await db
    .select({ settings: users.settings })
    .from(users)
    .where(eq(users.id, userId));
  const settings = user?.settings ?? {};

  return {
    morningSummaryEnabled: settings.morningSummaryEnabled,
    eveningSummaryEnabled: settings.eveningSummaryEnabled,
    summarySpaces: settings.summarySpaces,
    outlineApiUrl: settings.outlineApiUrl && withoutCredentials(settings.outlineApiUrl),
    outlineCollectionId: settings.outlineCollectionId
  };
}

export async function exportUserData(db: Database, userId: string) {
  return {
    settings: await loadSettings(db, userId),
    boards: await db.select().from(boards).where(eq(boards.userId, userId)),
    columns: await db
      .select(getTableColumns(columns))
      .from(columns)
      .innerJoin(boards, eq(columns.boardId, boards.id))
      .where(eq(boards.userId, userId)),
    tasks: await db.select().from(tasks).where(eq(tasks.userId, userId)),
    subtasks: await db
      .select(getTableColumns(subtasks))
      .from(subtasks)
      .innerJoin(tasks, eq(subtasks.taskId, tasks.id))
      .where(eq(tasks.userId, userId)),
    taskCompletions: await db
      .select()
      .from(taskCompletions)
      .where(eq(taskCompletions.userId, userId)),
    taskRecurrenceExceptions: await db
      .select()
      .from(taskRecurrenceExceptions)
      .where(eq(taskRecurrenceExceptions.userId, userId)),
    inboxItems: await db.select().from(inboxItems).where(eq(inboxItems.userId, userId)),
    reminders: await db.select().from(reminders).where(eq(reminders.userId, userId)),
    habits: await db.select().from(habits).where(eq(habits.userId, userId)),
    habitLogs: await db
      .select(getTableColumns(habitLogs))
      .from(habitLogs)
      .innerJoin(habits, eq(habitLogs.habitId, habits.id))
      .where(eq(habits.userId, userId)),
    pomodoroSessions: await db
      .select()
      .from(pomodoroSessions)
      .where(eq(pomodoroSessions.userId, userId)),
    externalCalendars: await db
      .select()
      .from(externalCalendars)
      .where(eq(externalCalendars.userId, userId))
  };
}
