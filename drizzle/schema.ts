import {
  pgTable,
  text,
  timestamp,
  uuid,
  jsonb,
  varchar,
  boolean,
  integer,
  pgEnum,
  date,
  index,
  uniqueIndex,
  type AnyPgColumn
} from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';

export const spaceEnum = pgEnum('space_enum', ['work', 'personal']);

// Users table (integrated with HamCloud auth)
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  name: varchar('name', { length: 255 }),
  oidcSubject: varchar('oidc_subject', { length: 255 }).unique(), // HamAuth account ID, survives email changes
  settings: jsonb('settings')
    .$type<{
      eveningSummaryEnabled?: boolean;
      morningSummaryEnabled?: boolean;
      summarySpaces?: ('work' | 'personal')[];
      outlineApiUrl?: string;
      outlineApiKey?: string;
      outlineCollectionId?: string;
    }>()
    .default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull()
});

// API Tokens table for external API access
export const apiTokens = pgTable('api_tokens', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: varchar('name', { length: 255 }).notNull(), // User-friendly name
  token: text('token').notNull().unique(), // Hashed token value
  lastUsedAt: timestamp('last_used_at'),
  expiresAt: timestamp('expires_at'), // Optional expiration
  createdAt: timestamp('created_at').defaultNow().notNull()
});

// Boards table
export const boards = pgTable(
  'boards',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .references(() => users.id)
      .notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    description: text('description'),
    space: spaceEnum('space').notNull(), // 'work' or 'personal'
    columnOrder: jsonb('column_order').notNull().default([]),
    settings: jsonb('settings')
      .$type<{
        reminderMinutesBefore?: number;
        enableAutoReminders?: boolean;
        dailySummaryEnabled?: boolean;
      }>()
      .default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull()
  },
  (table) => [index('boards_user_id_idx').on(table.userId)]
);

// Columns table
export const columns = pgTable(
  'columns',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    boardId: uuid('board_id')
      .references(() => boards.id, { onDelete: 'cascade' })
      .notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    position: integer('position').notNull().default(0),
    wipLimit: integer('wip_limit'), // Work In Progress limit
    taskOrder: jsonb('task_order').notNull().default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull()
  },
  (table) => [index('columns_board_id_idx').on(table.boardId)]
);

// Tasks table
export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    columnId: uuid('column_id')
      .references(() => columns.id, { onDelete: 'cascade' })
      .notNull(),
    userId: uuid('user_id')
      .references(() => users.id)
      .notNull(),
    title: varchar('title', { length: 500 }).notNull(),
    description: text('description'),
    dueDate: timestamp('due_date'),
    priority: varchar('priority', { length: 20 }), // 'low', 'medium', 'high', 'urgent'
    noteId: varchar('note_id', { length: 255 }), // Link to Notes Server
    labels: jsonb('labels').$type<string[]>().default([]), // Array of label strings
    recurringPattern: varchar('recurring_pattern', { length: 100 }), // 'daily', 'weekly', 'monthly', 'custom:cron'
    recurringEndDate: timestamp('recurring_end_date'), // When to stop recurring (optional)
    parentTaskId: uuid('parent_task_id').references((): AnyPgColumn => tasks.id, {
      onDelete: 'set null'
    }),
    reminderMinutesBefore: integer('reminder_minutes_before'), // Task-level override (NULL = use board default)
    completedAt: timestamp('completed_at'), // When the task entered a Done column (NULL = open)
    metadata: jsonb('metadata')
      .$type<{
        link?: string;
        attachments?: string[];
        estimatedTime?: number;
        actualTime?: number;
        tags?: string[];
        customFields?: Record<string, unknown>;
      }>()
      .default({}), // Flexible metadata for future extensions
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull()
  },
  (table) => [
    index('tasks_user_id_idx').on(table.userId),
    index('tasks_column_id_idx').on(table.columnId)
  ]
);

// Subtasks table
export const subtasks = pgTable(
  'subtasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    taskId: uuid('task_id')
      .references(() => tasks.id, { onDelete: 'cascade' })
      .notNull(),
    title: varchar('title', { length: 500 }).notNull(),
    completed: boolean('completed').default(false),
    order: integer('order').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull()
  },
  (table) => [index('subtasks_task_id_idx').on(table.taskId)]
);

// Reminders table
export const reminders = pgTable(
  'reminders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .references(() => users.id)
      .notNull(),
    taskId: uuid('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
    reminderTime: timestamp('reminder_time').notNull(),
    message: text('message').notNull(),
    sent: boolean('sent').default(false),
    platform: varchar('platform', { length: 50 }), // 'discord', 'slack', 'telegram'
    createdAt: timestamp('created_at').defaultNow().notNull()
  },
  (table) => [
    index('reminders_task_id_idx').on(table.taskId),
    index('reminders_unsent_time_idx')
      .on(table.reminderTime)
      .where(sql`${table.sent} = false`)
  ]
);

// Inbox items table
export const inboxItems = pgTable('inbox_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .references(() => users.id)
    .notNull(),
  title: varchar('title', { length: 500 }).notNull(),
  description: text('description'),
  source: varchar('source', { length: 50 }), // 'command', 'hambot', 'email'
  space: spaceEnum('space').notNull(), // 'work' or 'personal'
  processed: boolean('processed').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull()
});

// Habits table
export const habits = pgTable('habits', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .references(() => users.id)
    .notNull(),
  name: varchar('name', { length: 255 }).notNull(),
  description: text('description'),
  frequency: varchar('frequency', { length: 50 }).notNull(), // 'daily', 'weekly'
  targetDays: integer('target_days').array(), // For weekly habits: [0,1,2,3,4] = weekdays
  reminderTime: varchar('reminder_time', { length: 5 }), // Optional time in HH:mm format (e.g., "07:00", "18:30")
  space: varchar('space', { length: 20 }).notNull(), // 'work' or 'personal'
  color: text('color'),
  active: boolean('active').default(true).notNull(),
  metadata: jsonb('metadata')
    .$type<{
      link?: string;
      customFields?: Record<string, unknown>;
    }>()
    .default({}), // Flexible metadata including links
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull()
});

// Habit logs table
export const habitLogs = pgTable(
  'habit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    habitId: uuid('habit_id')
      .references(() => habits.id, { onDelete: 'cascade' })
      .notNull(),
    date: timestamp('date'),
    completedAt: timestamp('completed_at').notNull(),
    completed: boolean('completed').default(false),
    note: text('note'),
    createdAt: timestamp('created_at').defaultNow().notNull()
  },
  (table) => [uniqueIndex('habit_logs_habit_date_idx').on(table.habitId, table.date)]
);

// Pomodoro sessions table
export const pomodoroSessions = pgTable(
  'pomodoro_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .references(() => users.id)
      .notNull(),
    taskId: uuid('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    duration: integer('duration').notNull(), // in minutes
    type: varchar('type', { length: 50 }), // 'focus', 'break', 'long_break'
    startTime: timestamp('start_time').notNull(),
    endTime: timestamp('end_time'),
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull()
  },
  (table) => [uniqueIndex('pomodoro_sessions_user_start_idx').on(table.userId, table.startTime)]
);

// Active Pomodoro timer state (one per user)
export const pomodoroActiveState = pgTable('pomodoro_active_state', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  type: varchar('type', { length: 20 }).notNull(), // 'work', 'short-break', 'long-break'
  duration: integer('duration').notNull(), // total duration in seconds
  timeLeft: integer('time_left').notNull(), // remaining time in seconds
  isRunning: boolean('is_running').notNull().default(false),
  startTime: timestamp('start_time'), // when timer was started (for drift correction)
  completedSessions: integer('completed_sessions').notNull().default(0),
  taskId: uuid('task_id').references(() => tasks.id, { onDelete: 'set null' }),
  taskTitle: text('task_title'),
  updatedAt: timestamp('updated_at').defaultNow().notNull()
});

// External calendars table for iCal URL subscriptions
export const externalCalendars = pgTable('external_calendars', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: varchar('name', { length: 255 }).notNull(), // User-friendly name
  icalUrl: text('ical_url').notNull(), // .ics subscription URL
  space: spaceEnum('space').notNull(), // 'work' or 'personal'
  color: varchar('color', { length: 50 }).notNull(), // Park UI color token (e.g., 'blue', 'green')
  enabled: boolean('enabled').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull()
});

// Relations
export const tasksRelations = relations(tasks, ({ many, one }) => ({
  subtasks: many(subtasks),
  column: one(columns, {
    fields: [tasks.columnId],
    references: [columns.id]
  }),
  completions: many(taskCompletions)
}));

export const subtasksRelations = relations(subtasks, ({ one }) => ({
  task: one(tasks, {
    fields: [subtasks.taskId],
    references: [tasks.id]
  })
}));

export const columnsRelations = relations(columns, ({ one, many }) => ({
  board: one(boards, {
    fields: [columns.boardId],
    references: [boards.id]
  }),
  tasks: many(tasks)
}));

export const boardsRelations = relations(boards, ({ many }) => ({
  columns: many(columns)
}));

// Task completions table to track which dates a recurring task has been completed
export const taskCompletions = pgTable(
  'task_completions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    completedDate: date('completed_date').notNull(), // The specific date this instance was completed
    completedAt: timestamp('completed_at').defaultNow().notNull(), // When the user marked it complete
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' })
  },
  (table) => [uniqueIndex('task_completions_task_date_idx').on(table.taskId, table.completedDate)]
);

export const taskRecurrenceExceptions = pgTable(
  'task_recurrence_exceptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    instanceDate: date('instance_date').notNull(),
    kind: varchar('kind', { length: 20 }).$type<'skip' | 'move' | 'override'>().notNull(),
    movedTo: timestamp('moved_to'),
    titleOverride: varchar('title_override', { length: 500 }),
    descriptionOverride: text('description_override'),
    linkOverride: text('link_override'),
    note: text('note'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull()
  },
  (table) => [
    uniqueIndex('task_recurrence_exceptions_task_date_idx').on(table.taskId, table.instanceDate)
  ]
);

export const taskRecurrenceExceptionsRelations = relations(taskRecurrenceExceptions, ({ one }) => ({
  task: one(tasks, {
    fields: [taskRecurrenceExceptions.taskId],
    references: [tasks.id]
  }),
  user: one(users, {
    fields: [taskRecurrenceExceptions.userId],
    references: [users.id]
  })
}));

// Add relation to tasks
export const taskCompletionsRelations = relations(taskCompletions, ({ one }) => ({
  task: one(tasks, {
    fields: [taskCompletions.taskId],
    references: [tasks.id]
  }),
  user: one(users, {
    fields: [taskCompletions.userId],
    references: [users.id]
  })
}));

export const apiTokensRelations = relations(apiTokens, ({ one }) => ({
  user: one(users, {
    fields: [apiTokens.userId],
    references: [users.id]
  })
}));
