import { and, count, eq, gte, inArray, isNotNull, lte } from 'drizzle-orm';
import { boards, columns, taskCompletions, tasks } from '../../../drizzle/schema';
import type { Database } from '../db';
import type { CalendarEvent } from '../../shared/types/calendar';
import { isDeclined } from '../../shared/utils/ownerAnswer';
import {
  getJstDayEnd,
  getJstDayStart,
  getJstMsOfDay,
  shiftDateKey,
  toJstDateKey
} from '../../shared/utils/timezone';
import { isHabitDue } from '../utils/habit-stats';
import { loadTaskEvents, sortByDueDate, type AgendaRange } from './agenda-events';
import { fetchCompletedDates, listHabits } from './habit-queries';

type Space = 'work' | 'personal';

const UPCOMING_DAYS = 7;
const PRIORITY_EMOJI: Record<string, string> = {
  urgent: '🔴',
  high: '🟠',
  medium: '🟡',
  low: '🟢'
};

const spaceEmoji = (space?: string | null) => (space === 'work' ? '💼' : '🏠');

const formatDate = (event: CalendarEvent) =>
  new Date(event.dueDate!).toLocaleDateString('ja-JP', {
    month: 'short',
    day: 'numeric',
    timeZone: 'Asia/Tokyo'
  });

const formatTime = (event: CalendarEvent) =>
  getJstMsOfDay(new Date(event.dueDate!)) === 0
    ? 'all day'
    : new Date(event.dueDate!).toLocaleTimeString('ja-JP', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Tokyo'
      });

const listTasks = (
  heading: string,
  events: CalendarEvent[],
  detail: (event: CalendarEvent) => string
) =>
  [
    `${heading} (${events.length}):`,
    ...events.map(
      (event) =>
        `  ${PRIORITY_EMOJI[event.priority ?? ''] ?? '⚪'} ${event.title}${detail(event)} ${spaceEmoji(event.space)}`
    )
  ].join('\n');

const firstOfEachTask = (events: CalendarEvent[]) => [
  ...new Map(events.toReversed().map((event) => [event.id, event])).values()
];

export class SummaryService {
  constructor(
    private db: Database,
    private instanceUrl: string = process.env.FRONTEND_URL || 'http://localhost:3000'
  ) {}

  private async loadOpenTasks(
    userId: string,
    spaces: Space[],
    range: Pick<AgendaRange, 'start' | 'end' | 'includeOverdue' | 'now'>
  ) {
    const events = await loadTaskEvents(this.db, {
      ...range,
      userId,
      space: spaces.length === 1 ? spaces[0] : 'all'
    });
    return sortByDueDate(events.filter((event) => !event.completed && !isDeclined(event)));
  }

  private async loadToday(userId: string, spaces: Space[], now: Date) {
    const start = getJstDayStart(toJstDateKey(now));
    const open = await this.loadOpenTasks(userId, spaces, {
      start,
      end: getJstDayEnd(toJstDateKey(now)),
      includeOverdue: true,
      now
    });
    return {
      overdue: open.filter((event) => new Date(event.dueDate!) < start),
      today: open.filter((event) => new Date(event.dueDate!) >= start)
    };
  }

  /**
   * What is overdue, due today and due in the next 7 days, by JST day
   */
  async generateMorningSummary(
    userId: string,
    spaces: Space[] = ['work', 'personal'],
    now: Date = new Date()
  ): Promise<string> {
    const todayKey = toJstDateKey(now);
    const { overdue, today } = await this.loadToday(userId, spaces, now);
    const upcoming = await this.loadOpenTasks(userId, spaces, {
      start: getJstDayStart(shiftDateKey(todayKey, 1)),
      end: getJstDayEnd(shiftDateKey(todayKey, UPCOMING_DAYS)),
      now
    });
    const nextDates = sortByDueDate(firstOfEachTask(upcoming));
    const spaceLabel = spaces.length === 2 ? 'work & personal' : spaces[0];

    return [
      `Good morning! 🌅\n\nHere's your ${spaceLabel} agenda for today:`,
      overdue.length &&
        listTasks('⚠️ Overdue Tasks', overdue, (event) => ` - ${formatDate(event)}`),
      today.length
        ? listTasks('📋 Tasks Due Today', today, (event) => ` - ${formatTime(event)}`)
        : '📋 No tasks due today!',
      nextDates.length &&
        listTasks('📅 Upcoming (Next 7 Days)', nextDates, (event) => ` - ${formatDate(event)}`),
      'Have a productive day! 💪',
      `🔗 View HamFlow: ${this.instanceUrl}`
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  private async countCompletedTasks(userId: string, spaces: Space[], start: Date, end: Date) {
    const inScope = and(eq(tasks.userId, userId), inArray(boards.space, spaces));
    const [[oneOff], [repeating]] = await Promise.all([
      this.db
        .select({ total: count() })
        .from(tasks)
        .innerJoin(columns, eq(tasks.columnId, columns.id))
        .innerJoin(boards, eq(columns.boardId, boards.id))
        .where(
          and(
            inScope,
            isNotNull(tasks.completedAt),
            gte(tasks.completedAt, start),
            lte(tasks.completedAt, end)
          )
        ),
      this.db
        .select({ total: count() })
        .from(taskCompletions)
        .innerJoin(tasks, eq(taskCompletions.taskId, tasks.id))
        .innerJoin(columns, eq(tasks.columnId, columns.id))
        .innerJoin(boards, eq(columns.boardId, boards.id))
        .where(
          and(
            inScope,
            gte(taskCompletions.completedAt, start),
            lte(taskCompletions.completedAt, end)
          )
        )
    ]);
    return oneOff.total + repeating.total;
  }

  /**
   * What was completed today, what is still open, and which habits are left, by JST day
   */
  async generateEveningSummary(
    userId: string,
    spaces: Space[] = ['work', 'personal'],
    now: Date = new Date()
  ): Promise<string> {
    const todayKey = toJstDateKey(now);
    const { overdue, today } = await this.loadToday(userId, spaces, now);
    const completedTasks = await this.countCompletedTasks(
      userId,
      spaces,
      getJstDayStart(todayKey),
      getJstDayEnd(todayKey)
    );

    const activeHabits = await listHabits(this.db, { userId, space: 'all', activeOnly: true });
    const dueHabits = activeHabits.filter(
      (habit) => spaces.includes(habit.space as Space) && isHabitDue(habit, todayKey)
    );
    const completedDates = await fetchCompletedDates(
      this.db,
      dueHabits.map((habit) => habit.id),
      todayKey
    );
    const openHabits = dueHabits.filter((habit) => !completedDates.get(habit.id)?.has(todayKey));

    const unfinished = [...overdue, ...today];
    const spaceLabel = spaces.length === 2 ? 'work & personal' : spaces[0];

    return [
      `Good evening! 🌙\n\nHere's your ${spaceLabel} daily summary:`,
      `✅ Completed today: ${completedTasks} tasks, ${dueHabits.length - openHabits.length} habits`,
      unfinished.length
        ? listTasks('⏳ Unfinished Tasks', unfinished, (event) =>
            overdue.includes(event) ? ' (OVERDUE)' : ''
          )
        : '✅ All tasks completed!',
      openHabits.length
        ? [
            `⏳ Incomplete Habits (${openHabits.length}):`,
            ...openHabits.map((habit) => `  • ${habit.name} ${spaceEmoji(habit.space)}`)
          ].join('\n')
        : '✅ All habits completed!',
      'Rest well! Tomorrow is a new day. 🌟',
      `🔗 View HamFlow: ${this.instanceUrl}`
    ].join('\n\n');
  }
}
