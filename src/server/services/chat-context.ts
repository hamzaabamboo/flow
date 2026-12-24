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
const PLAN_DAYS = 14;
const WHITESPACE = /[\s\u0085]+/g;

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

const quote = (name = '') => JSON.stringify(name.replace(WHITESPACE, ' '));

function describePlan({ title, dueDate, type, boardName, externalCalendarName }: CalendarEvent) {
  const date = new Date(dueDate!);
  const [day, time] = formatJst(date).split('T');
  const weekday = DAY_NAMES[getJstDateComponents(date).dayOfWeek];
  const start = time.startsWith('00:00') ? '' : ` ${time.slice(0, 5)}`;
  const source =
    type === 'external'
      ? `event in ${quote(externalCalendarName)}`
      : `task due, board ${quote(boardName)}`;
  return `- ${day} (${weekday})${start} | ${quote(title)} | ${source}`;
}

function describePlans(plans: CalendarEvent[], now: Date): string {
  const today = toJstDateKey(now);
  const monday = shiftDateKey(today, -((getJstDateComponents(now).dayOfWeek + 6) % 7));
  const periods = [
    ['Today', today, today],
    ['Tomorrow', shiftDateKey(today, 1), shiftDateKey(today, 1)],
    ['This week, from today', today, shiftDateKey(monday, 6)],
    ['Next week', shiftDateKey(monday, 7), shiftDateKey(monday, 13)],
    [`Next ${PLAN_DAYS} days`, today, shiftDateKey(today, PLAN_DAYS)]
  ];
  const section = (name: string, matches: (day: string) => boolean) => {
    const lines = plans.filter(({ dueDate }) => matches(toJstDateKey(dueDate!))).map(describePlan);
    return `### ${name}\n${lines.join('\n') || 'Nothing is planned.'}`;
  };

  return [
    '## Plans, sorted by period',
    section('Overdue', (day) => day < today),
    ...periods.map(([name, first, last]) =>
      section(
        `${name}: ${first === last ? first : `${first} to ${last}`}`,
        (day) => day >= first && day <= last
      )
    )
  ].join('\n\n');
}

function describeOpenTasks(openTasks: TaskMatch[]): string {
  if (openTasks.length === 0) return '## Open Tasks\nThere are no open tasks in this space.';

  const lines = openTasks.map(({ task, boardName, columnName }) => {
    const due = task.dueDate ? formatJst(task.dueDate) : undefined;
    return JSON.stringify({
      id: task.id,
      title: task.title.replace(WHITESPACE, ' '),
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

export function readChatAnswer(text: string): ChatAnswer {
  const answer: unknown = JSON.parse(stripCodeFence(text), (_key, value) => value ?? undefined);
  const parsed = ChatAnswerSchema.safeParse(answer);
  if (parsed.success) return parsed.data;
  return ChatAnswerSchema.omit({ action: true }).parse(answer);
}
