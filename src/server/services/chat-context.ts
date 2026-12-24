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
import { loadExternalEvents, loadTaskEvents, sortByDueDate } from './agenda-events';
import {
  DAY_NAMES,
  describeBoards,
  describeTime,
  formatJst,
  type CommandBoard,
  type Space
} from './command-context';
import { selectMatches, type TaskMatch } from './command-tasks';

export const OPEN_TASK_LIMIT = 30;
const PLAN_DAYS = 31;
const WHITESPACE = /[\s\u0085]+/g;

const plain = (name: string) => name.replace(WHITESPACE, ' ').replace(/["\\]/g, '”');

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

export async function loadPlans(
  db: Database,
  userId: string,
  space: Space
): Promise<CalendarEvent[]> {
  const today = toJstDateKey(new Date());
  const range = {
    userId,
    space,
    start: getJstDayStart(today),
    end: getJstDayEnd(shiftDateKey(today, PLAN_DAYS))
  };
  const [taskEvents, externalEvents] = await Promise.all([
    loadTaskEvents(db, { ...range, includeOverdue: true }),
    loadExternalEvents(db, range)
  ]);
  return sortByDueDate([...taskEvents, ...externalEvents]).filter(
    ({ completed, dueDate }) => !completed && dueDate
  );
}

const describeDay = (day: string) =>
  `${day} (${DAY_NAMES[getJstDateComponents(getJstDayStart(day)).dayOfWeek]})`;

function describePlan({ title, dueDate, type }: CalendarEvent) {
  const time = formatJst(new Date(dueDate!)).slice(11, 16);
  return `${time === '00:00' ? '' : `${time} `}${plain(title)} [${type === 'external' ? 'event' : 'task'}]`;
}

function describePlans(plans: CalendarEvent[], now: Date): string {
  const today = toJstDateKey(now);
  const monday = shiftDateKey(today, -((getJstDateComponents(now).dayOfWeek + 6) % 7));
  const dated = plans.map((plan) => ({
    day: toJstDateKey(plan.dueDate!),
    text: describePlan(plan)
  }));
  const section = (name: string, first: string, last: string) => {
    const lines = dated
      .filter(({ day }) => day >= first && day <= last)
      .map(({ day, text }) => `- ${describeDay(day)} ${text}`);
    return `### ${name}\n${lines.join('\n') || 'Nothing is planned.'}`;
  };
  const range = (name: string, first: string, last: string) =>
    section(`${name}: ${first === last ? first : `${first} to ${last}`}`, first, last);
  const tomorrow = shiftDateKey(today, 1);
  const dayByDay = Array.from({ length: PLAN_DAYS + 1 }, (_, index) => {
    const date = shiftDateKey(today, index);
    const texts = dated.filter(({ day }) => day === date).map(({ text }) => `  - ${text}`);
    return `- ${describeDay(date)}${texts.length ? `\n${texts.join('\n')}` : ': nothing'}`;
  });

  return [
    '## Plans, sorted by period',
    section('Overdue', '', shiftDateKey(today, -1)),
    range('Today', today, today),
    range('Tomorrow', tomorrow, tomorrow),
    range('This week, from today', today, shiftDateKey(monday, 6)),
    range('Next week', shiftDateKey(monday, 7), shiftDateKey(monday, 13)),
    `### Day by day, the next ${PLAN_DAYS} days\n${dayByDay.join('\n')}\n- later than ${shiftDateKey(today, PLAN_DAYS)}: not listed here, so unknown`
  ].join('\n\n');
}

function describeOpenTasks(openTasks: TaskMatch[]): string {
  if (openTasks.length === 0) return '## Open Tasks\nThere are no open tasks in this space.';

  const lines = openTasks.map(({ task, boardName, columnName }) => {
    const due = task.dueDate ? formatJst(task.dueDate) : undefined;
    return JSON.stringify({
      id: task.id,
      title: plain(task.title),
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
  plans: CalendarEvent[]
) =>
  [
    describeTime(new Date()),
    `## Space\nThe owner is in the ${space} space. The boards and tasks below belong to it.`,
    describeBoards(userBoards, space),
    describeOpenTasks(openTasks),
    describePlans(plans, new Date()),
    `## Message from the owner\n${message}`
  ]
    .filter(Boolean)
    .join('\n\n');

const REPLY_START = /^\{\s*"reply"\s*:\s*"/;
const ACTION_START = /"action"\s*:\s*\{/;
const EMPTY_ACTION = /^"action"\s*:\s*null$/;
const ESCAPES: Record<string, string> = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };

const withoutEnd = (text: string, end: string) =>
  text.endsWith(end) ? text.slice(0, -end.length).trimEnd() : text;

const unescapeJson = (text: string) =>
  text.replace(/\\(?:u([\da-f]{4})|([\s\S]))/gi, (_match, code?: string, char = '') =>
    code ? String.fromCharCode(parseInt(code, 16)) : (ESCAPES[char] ?? char)
  );

// The model sometimes forgets to escape quotation marks inside its reply
function rescueReply(text: string): string | undefined {
  const start = REPLY_START.exec(text);
  if (!start || ACTION_START.test(text)) return undefined;

  let reply = withoutEnd(text.slice(start[0].length).trimEnd(), '}');
  const actionAt = reply.lastIndexOf('"action"');
  if (actionAt !== -1 && EMPTY_ACTION.test(reply.slice(actionAt))) {
    reply = reply.slice(0, actionAt).trimEnd();
  }
  reply = withoutEnd(reply, ',');
  return reply.endsWith('"') ? unescapeJson(reply.slice(0, -1)).trim() : undefined;
}

function parseAnswer(text: string): unknown {
  try {
    return JSON.parse(text, (_key, value) => value ?? undefined);
  } catch (error) {
    const reply = rescueReply(text);
    if (!reply) throw error;
    return { reply };
  }
}

export function readChatAnswer(text: string): ChatAnswer {
  const answer = parseAnswer(stripCodeFence(text));
  const parsed = ChatAnswerSchema.safeParse(answer);
  if (parsed.success) return parsed.data;
  return ChatAnswerSchema.omit({ action: true }).parse(answer);
}
