import ical, { ICalEventStatus } from 'ical-generator';
import { and, eq, isNotNull } from 'drizzle-orm';
import { boards, columns, habits, tasks } from '../../../drizzle/schema';
import type { Database } from '../db';
import { APP_TIMEZONE } from '../../shared/constants';
import { isDeclined } from '../../shared/utils/ownerAnswer';
import {
  getJstDayStart,
  getJstMsOfDay,
  shiftDateKey,
  toJstDateKey,
  utcToJst
} from '../../shared/utils/timezone';
import type { RecurrenceExceptionRecord } from '../utils/recurring';
import { getTaskCompletionState } from '../utils/taskCompletion';
import { loadExceptions } from './agenda-events';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const PRIORITIES: Record<string, number> = { urgent: 1, high: 3, medium: 5, low: 7 };

const JST_VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${APP_TIMEZONE}`,
  'BEGIN:STANDARD',
  'DTSTART:19700101T000000',
  'TZOFFSETFROM:+0900',
  'TZOFFSETTO:+0900',
  'TZNAME:JST',
  'END:STANDARD',
  'END:VTIMEZONE'
].join('\r\n');

const loadFeedTasks = (db: Database, userId: string) =>
  db
    .select({
      id: tasks.id,
      title: tasks.title,
      description: tasks.description,
      dueDate: tasks.dueDate,
      priority: tasks.priority,
      labels: tasks.labels,
      columnName: columns.name,
      recurringPattern: tasks.recurringPattern,
      recurringEndDate: tasks.recurringEndDate,
      metadata: tasks.metadata,
      boardId: boards.id,
      boardName: boards.name,
      space: boards.space
    })
    .from(tasks)
    .leftJoin(columns, eq(tasks.columnId, columns.id))
    .leftJoin(boards, eq(columns.boardId, boards.id))
    .where(and(eq(tasks.userId, userId), isNotNull(tasks.dueDate)));

type FeedTask = Awaited<ReturnType<typeof loadFeedTasks>>[number];
type FeedHabit = typeof habits.$inferSelect;

const withLink = (description: string | null | undefined, link: string | null | undefined) =>
  [description, link && `Link: ${link}`].filter(Boolean).join('\n\n') || undefined;

const compactDate = (dateKey: string) => dateKey.replaceAll('-', '');

const compactUtc = (date: Date) => `${date.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;

const eventTimes = (start: Date, allDay: boolean, durationMs: number) => {
  if (!allDay) {
    return {
      start: utcToJst(start),
      end: utcToJst(new Date(start.getTime() + durationMs)),
      timezone: APP_TIMEZONE
    };
  }
  const day = Date.parse(toJstDateKey(start));
  return { start: new Date(day), end: new Date(day + DAY_MS), allDay: true };
};

const recurrenceRule = (pattern: string, firstDate: string) => {
  const [, month, day] = firstDate.split('-').map(Number);
  switch (pattern) {
    case 'daily':
      return 'FREQ=DAILY';
    case 'weekly':
      return 'FREQ=WEEKLY';
    case 'biweekly':
      return 'FREQ=WEEKLY;INTERVAL=2';
    case 'end_of_month':
      return 'FREQ=MONTHLY;BYMONTHDAY=-1';
    case 'monthly': {
      if (day <= 28) return 'FREQ=MONTHLY';
      const candidates = Array.from({ length: day - 27 }, (_, index) => 28 + index);
      return `FREQ=MONTHLY;BYMONTHDAY=${candidates.join(',')};BYSETPOS=-1`;
    }
    case 'yearly':
      return month === 2 && day === 29 ? 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1' : 'FREQ=YEARLY';
    default:
      return null;
  }
};

const buildRepeating = (
  task: FeedTask,
  dueDate: Date,
  allDay: boolean,
  exceptions: RecurrenceExceptionRecord[]
) => {
  const rule = recurrenceRule(task.recurringPattern!.toLowerCase(), toJstDateKey(dueDate));
  if (!rule) return null;

  const lines = [`RRULE:${rule}`];
  if (task.recurringEndDate) {
    const lastDate = toJstDateKey(task.recurringEndDate);
    const until = allDay
      ? compactDate(lastDate)
      : compactUtc(new Date(getJstDayStart(shiftDateKey(lastDate, 1)).getTime() - 1000));
    lines[0] += `;UNTIL=${until}`;
  }

  if (exceptions.length) {
    const time = new Date(getJstMsOfDay(dueDate)).toISOString().slice(11, 19).replaceAll(':', '');
    const dates = exceptions.map(({ instanceDate }) => compactDate(instanceDate));
    lines.push(
      allDay
        ? `EXDATE;VALUE=DATE:${dates.join(',')}`
        : `EXDATE;TZID=${APP_TIMEZONE}:${dates.map((date) => `${date}T${time}`).join(',')}`
    );
  }
  return lines.join('\r\n');
};

const firstHabitDate = (habit: FeedHabit) => {
  const created = toJstDateKey(habit.createdAt);
  if (habit.frequency !== 'weekly' || !habit.targetDays?.length) return created;
  const days = Array.from({ length: 7 }, (_, offset) => shiftDateKey(created, offset));
  return days.find((day) => habit.targetDays!.includes(new Date(day).getUTCDay())) ?? created;
};

export async function buildCalendarFeed(db: Database, userId: string): Promise<string> {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  const calendar = ical({
    name: 'HamFlow Tasks & Habits',
    description: 'Your tasks and habits from HamFlow',
    prodId: { company: 'HamFlow', product: 'Tasks Calendar' },
    timezone: { name: null, generator: () => JST_VTIMEZONE }
  });

  const feedTasks = await loadFeedTasks(db, userId);
  const exceptionsMap = await loadExceptions(
    db,
    feedTasks.filter((task) => task.recurringPattern).map((task) => task.id)
  );

  for (const task of feedTasks) {
    if (!task.dueDate) continue;
    const dueDate = new Date(task.dueDate);
    const allDay = getJstMsOfDay(dueDate) === 0;
    const space = task.space || 'work';
    const replaced = [...(exceptionsMap.get(task.id)?.values() ?? [])];
    const shared = {
      categories: [{ name: space }, { name: task.boardName || 'tasks' }],
      priority: task.priority ? (PRIORITIES[task.priority] ?? 5) : undefined,
      status:
        getTaskCompletionState(task) || isDeclined(task)
          ? ICalEventStatus.CANCELLED
          : ICalEventStatus.CONFIRMED,
      url: task.boardId
        ? `${frontendUrl}/board/${task.boardId}?task=${task.id}`
        : `${frontendUrl}/agenda?date=${toJstDateKey(dueDate)}`
    };

    calendar.createEvent({
      ...shared,
      ...eventTimes(dueDate, allDay, HOUR_MS),
      id: task.id,
      summary: `[${space}] ${task.title}`,
      description: withLink(task.description, task.metadata?.link),
      repeating: task.recurringPattern ? buildRepeating(task, dueDate, allDay, replaced) : undefined
    });

    for (const exception of replaced) {
      if (exception.kind === 'skip') continue;
      const start = exception.movedTo
        ? new Date(exception.movedTo)
        : new Date(getJstDayStart(exception.instanceDate).getTime() + getJstMsOfDay(dueDate));
      calendar.createEvent({
        ...shared,
        ...eventTimes(start, getJstMsOfDay(start) === 0, HOUR_MS),
        id: `${task.id}-${exception.instanceDate}`,
        summary: `[${space}] ${exception.titleOverride ?? task.title}`,
        description: withLink(
          exception.descriptionOverride ?? task.description,
          exception.linkOverride ?? task.metadata?.link
        )
      });
    }
  }

  const activeHabits = await db
    .select()
    .from(habits)
    .where(and(eq(habits.userId, userId), eq(habits.active, true)));

  for (const habit of activeHabits) {
    const firstDate = firstHabitDate(habit);
    const start = new Date(`${firstDate}T${habit.reminderTime || '09:00'}:00+09:00`);
    const byDay = (habit.targetDays ?? []).map((day) => WEEKDAYS[day]).join(',');
    calendar.createEvent({
      ...eventTimes(start, false, HOUR_MS / 2),
      id: `habit-${habit.id}`,
      summary: habit.name,
      description: withLink(habit.description, habit.metadata?.link),
      categories: [{ name: habit.space || 'personal' }, { name: 'habits' }],
      priority: 5,
      status: ICalEventStatus.CONFIRMED,
      url: `${frontendUrl}/agenda?date=${firstDate}`,
      repeating:
        habit.frequency === 'weekly'
          ? `RRULE:FREQ=WEEKLY${byDay && `;BYDAY=${byDay}`}`
          : habit.frequency === 'daily'
            ? 'RRULE:FREQ=DAILY'
            : undefined
    });
  }

  return calendar.toString();
}
