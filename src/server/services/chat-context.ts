import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { z } from 'zod';
import { tasks } from '../../../drizzle/schema';
import { ChatAnswerSchema } from '../../mastra/agents/chatAssistant';
import type { CalendarEvent } from '../../shared/types/calendar';
import {
  getJstDateComponents,
  getJstDayEnd,
  getJstDayStart,
  shiftDateKey,
  toJstDateKey
} from '../../shared/utils/timezone';
import type { Database } from '../db';
import { stripCodeFence } from '../utils/model-json';
import { isColumnDone } from '../utils/taskCompletion';
import { loadExternalEvents, sortByDueDate } from './agenda-events';
import {
  describeBoards,
  describeTime,
  formatJst,
  type CommandBoard,
  type Space
} from './command-context';
import { selectMatches, type TaskMatch } from './command-tasks';

export const OPEN_TASK_LIMIT = 30;
const EVENT_DAYS = 14;
const EVENT_LIMIT = 40;

export type ChatTurn = { role: 'user'; content: string } | { role: 'assistant'; content: string };

type ChatAnswer = z.infer<typeof ChatAnswerSchema>;

export async function loadOpenTasks(
  db: Database,
  userId: string,
  userBoards: CommandBoard[]
): Promise<TaskMatch[]> {
  const openColumnIds = userBoards.flatMap(({ columns }) =>
    columns.filter(({ name }) => !isColumnDone(name)).map(({ id }) => id)
  );
  if (openColumnIds.length === 0) return [];

  return selectMatches(db)
    .where(and(eq(tasks.userId, userId), inArray(tasks.columnId, openColumnIds)))
    .orderBy(asc(tasks.dueDate), desc(tasks.updatedAt))
    .limit(OPEN_TASK_LIMIT);
}

export async function loadChatEvents(
  db: Database,
  userId: string,
  space: Space
): Promise<CalendarEvent[]> {
  const today = toJstDateKey(new Date());
  const events = await loadExternalEvents(db, {
    userId,
    space,
    start: getJstDayStart(today),
    end: getJstDayEnd(shiftDateKey(today, EVENT_DAYS))
  });
  return sortByDueDate(events).slice(0, EVENT_LIMIT);
}

function describeWeek(now: Date): string {
  const today = toJstDateKey(now);
  const monday = shiftDateKey(today, -((getJstDateComponents(now).dayOfWeek + 6) % 7));
  return `## Weeks
- This week: ${monday} to ${shiftDateKey(monday, 6)}
- Next week: ${shiftDateKey(monday, 7)} to ${shiftDateKey(monday, 13)}`;
}

function describeEvents(events: CalendarEvent[]): string {
  const heading = `## Calendar Events (next ${EVENT_DAYS} days)`;
  if (events.length === 0) return `${heading}\nThere are no calendar events.`;

  const lines = events.map(({ title, dueDate, externalCalendarName }) =>
    JSON.stringify({
      title,
      start: dueDate ? formatJst(new Date(dueDate)) : undefined,
      calendar: externalCalendarName
    })
  );
  return `${heading}\n${lines.join('\n')}`;
}

function describeOpenTasks(openTasks: TaskMatch[]): string {
  if (openTasks.length === 0) return '## Open Tasks\nThere are no open tasks in this space.';

  const lines = openTasks.map(({ task, boardName, columnName }) => {
    const due = task.dueDate ? formatJst(task.dueDate) : undefined;
    return JSON.stringify({
      id: task.id,
      title: task.title,
      board: boardName,
      column: columnName,
      priority: task.priority ?? undefined,
      ...(task.recurringPattern ? { repeats: task.recurringPattern, firstDue: due } : { due })
    });
  });
  const cut =
    openTasks.length === OPEN_TASK_LIMIT
      ? `\nOnly the first ${OPEN_TASK_LIMIT} by due date are listed. There may be more.`
      : '';

  return `## Open Tasks\n${lines.join('\n')}${cut}`;
}

export const buildChatPrompt = (
  message: string,
  space: Space,
  userBoards: CommandBoard[],
  openTasks: TaskMatch[],
  events: CalendarEvent[]
) =>
  [
    describeTime(new Date()),
    describeWeek(new Date()),
    `## Space\nThe owner is in the ${space} space. The boards and tasks below belong to it.`,
    describeBoards(userBoards, space),
    describeOpenTasks(openTasks),
    describeEvents(events),
    `## Message from the owner\n${message}`
  ]
    .filter(Boolean)
    .join('\n\n');

export function readChatAnswer(text: string): ChatAnswer {
  const answer: unknown = JSON.parse(stripCodeFence(text), (_key, value) => value ?? undefined);
  const parsed = ChatAnswerSchema.safeParse(answer);
  if (parsed.success) return parsed.data;
  return ChatAnswerSchema.omit({ action: true }).parse(answer);
}
