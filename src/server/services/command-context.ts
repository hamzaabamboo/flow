import { and, eq, inArray } from 'drizzle-orm';
import type { z } from 'zod';
import { boards, columns } from '../../../drizzle/schema';
import type { CommandIntentSchema } from '../../mastra/agents/commandProcessor';
import type { Database } from '../db';
import { pickCaptureColumn, sortColumns } from '../../shared/utils/captureColumn';
import { getJstDateComponents } from '../../shared/utils/timezone';

export type CommandIntent = z.infer<typeof CommandIntentSchema>;

export type Space = 'work' | 'personal';

export const isSpace = (value: unknown): value is Space => value === 'work' || value === 'personal';

export interface CommandBoard {
  id: string;
  name: string;
  description: string | null;
  space: Space;
  columns: Array<{ id: string; name: string }>;
}

export interface CommandTurn {
  command: string;
  response: { action: string; data: Record<string, unknown> };
}

export interface CommandTarget {
  board: CommandBoard;
  column: { id: string; name: string };
}

export const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday'
];

const pad = (value: number) => String(value).padStart(2, '0');

export async function loadCommandBoards(
  db: Database,
  userId: string,
  space?: Space
): Promise<CommandBoard[]> {
  const userBoards = await db
    .select({
      id: boards.id,
      name: boards.name,
      description: boards.description,
      space: boards.space,
      columnOrder: boards.columnOrder
    })
    .from(boards)
    .where(and(eq(boards.userId, userId), space && eq(boards.space, space)));
  if (userBoards.length === 0) return [];

  const boardColumns = await db
    .select({ id: columns.id, name: columns.name, boardId: columns.boardId })
    .from(columns)
    .where(
      inArray(
        columns.boardId,
        userBoards.map((board) => board.id)
      )
    );

  return userBoards.map(({ columnOrder, ...board }) => ({
    ...board,
    columns: sortColumns(
      boardColumns.filter((column) => column.boardId === board.id),
      columnOrder as string[]
    ).map(({ id, name }) => ({ id, name }))
  }));
}

export function applyFollowUp(
  previous: Record<string, unknown> | undefined,
  intent: CommandIntent
): CommandIntent {
  if (!previous) return intent;

  const { boardId, columnId, directToBoard, ...details } = previous;
  const destination = { boardId, columnId, directToBoard };
  const hasNewDestination = Object.keys(destination).some((key) => key in intent);

  return {
    ...details,
    ...(hasNewDestination ? {} : destination),
    ...intent
  } as CommandIntent;
}

export function resolveCommandTarget(
  userBoards: CommandBoard[],
  intent: { boardId?: string; columnId?: string; directToBoard?: boolean }
): CommandTarget | undefined {
  if (intent.directToBoard === false) return undefined;

  const board =
    userBoards.find(({ columns: list }) => list.some(({ id }) => id === intent.columnId)) ??
    userBoards.find(({ id }) => id === intent.boardId);
  const column =
    board?.columns.find(({ id }) => id === intent.columnId) ??
    pickCaptureColumn(board?.columns ?? []);

  return board && column && { board, column };
}

export function formatJst(date: Date): string {
  const { year, month, day, hours, minutes } = getJstDateComponents(date);
  return `${year}-${pad(month)}-${pad(day)}T${pad(hours)}:${pad(minutes)}:00+09:00`;
}

export function describeTime(now: Date): string {
  const currentTime = formatJst(now);

  return `## Current Date and Time
- Current time (JST): ${currentTime}
- Current date: ${currentTime.slice(0, 10)}
- Day of week: ${DAY_NAMES[getJstDateComponents(now).dayOfWeek]}

Use this for calculating all relative dates like "today", "tomorrow", "end of today", "next Monday", etc.`;
}

export function describeBoards(userBoards: CommandBoard[], space?: Space): string {
  if (userBoards.length === 0) return '';

  const spaceRule = space
    ? ''
    : `**IMPORTANT**: You have access to boards from BOTH work and personal spaces. Each board has a "space" field. Analyze the task content to determine which space it belongs to:
- Work tasks: deployment, bugs, features, meetings, projects, work-related items → use "work" boards
- Personal tasks: shopping, errands, chores, personal projects, hobbies → use "personal" boards
Set the "space" field to "work" or "personal" based on your analysis.

`;

  return `## User's Boards and Columns
${JSON.stringify(userBoards, null, 2)}

${spaceRule}If the user specifies a board or column name, map it to the corresponding ID. Use board descriptions to understand what each board is for and intelligently route tasks. For example, if a user says "add deploy task" and the Engineering board has description "Software development and deployments", route it there. When creating tasks, you can suggest adding them directly to a specific column by setting "directToBoard": true, "boardId": "<board-id>", "columnId": "<column-id>", and "space": "<work-or-personal>". Otherwise, tasks will go to the inbox for manual processing.`;
}

function describeHistory(history: CommandTurn[]): string {
  if (history.length === 0) return '';

  const turns = history.map(
    ({ command, response }, index) =>
      `${index + 1}. User: "${command}"\n   Action: ${response.action}\n   Data: ${JSON.stringify(response.data)}`
  );

  return `## Previous Commands (for follow-up context)
${turns.join('\n\n')}

Use this conversation history to understand follow-up commands. For example, if the user says "change it to tomorrow" or "make it high priority", refer to the most recent command. When the new command changes the most recent result, answer with that whole result and change only what was asked. Set a field to null to remove it.`;
}

export const buildCommandPrompt = (
  command: string,
  userBoards: CommandBoard[],
  history: CommandTurn[],
  space?: Space
) =>
  [command, describeTime(new Date()), describeBoards(userBoards, space), describeHistory(history)]
    .filter(Boolean)
    .join('\n\n');
