import { APP_TIMEZONE } from '../../shared/constants';
import { shiftDateKey, toJstDateKey } from '../../shared/utils/timezone';
import type { Database } from '../db';
import { parseCaptureDate } from '../utils/capture';
import { isColumnDone } from '../utils/taskCompletion';
import {
  resolveCommandTarget,
  type CommandBoard,
  type CommandIntent,
  type Space
} from './command-context';
import { findOpenTask, resolveMoveTarget, type TaskMatch } from './command-tasks';

export interface SuggestedAction {
  action: string;
  data: Record<string, unknown>;
  description: string;
}

interface SuggestionContext {
  db: Database;
  userId: string;
  userBoards: CommandBoard[];
  text: string;
  space?: Space;
  knownTask?: TaskMatch;
}

const DEFAULT_REMINDER_DELAY_MS = 30 * 60 * 1000;

const formatInJst = (date: Date) =>
  date.toLocaleString('en-US', {
    timeZone: APP_TIMEZONE,
    dateStyle: 'medium',
    timeStyle: 'short'
  });

const suggestTask = (
  intent: CommandIntent,
  { userBoards, text, space }: SuggestionContext
): SuggestedAction => {
  const target = resolveCommandTarget(userBoards, intent);
  const title = intent.title || text;

  return {
    action: 'create_task',
    data: {
      title,
      description: intent.description,
      priority: intent.priority,
      deadline: parseCaptureDate(intent.deadline)?.toISOString(),
      labels: intent.labels,
      link: intent.link,
      space: target?.board.space ?? space ?? intent.space,
      boardId: target?.board.id,
      columnId: target?.column.id,
      directToBoard: Boolean(target)
    },
    description: target
      ? `Task "${title}" will be added to ${target.board.name} → ${target.column.name}`
      : `Task "${title}" will be added to your inbox`
  };
};

const suggestReminder = (intent: CommandIntent, text: string): SuggestedAction => {
  const message = intent.message || text;
  const reminderTime =
    parseCaptureDate(intent.reminderTime) ?? new Date(Date.now() + DEFAULT_REMINDER_DELAY_MS);

  return {
    action: 'create_reminder',
    data: { message, reminderTime: reminderTime.toISOString() },
    description: `Reminder "${message}" will be sent on ${formatInJst(reminderTime)}`
  };
};

async function suggestTaskChange(
  intent: CommandIntent,
  { db, userId, userBoards, knownTask }: SuggestionContext
): Promise<SuggestedAction | { problem: string }> {
  const reference = intent.taskRef || intent.title || '';
  const match = knownTask ?? (await findOpenTask(db, userId, reference));
  if (!match) return { problem: `No open task matches "${reference}"` };

  const { task, boardName, columnName } = match;
  const target =
    intent.action === 'move_task'
      ? resolveMoveTarget(
          userBoards,
          match,
          intent.destination,
          resolveCommandTarget(userBoards, intent)
        )
      : undefined;

  if (intent.action === 'complete_task' || (target && isColumnDone(target.column.name))) {
    return {
      action: 'complete_task',
      data: { taskId: task.id, title: task.title },
      description: `Complete "${task.title}" (${boardName} → ${columnName})`
    };
  }
  if (!target) return { problem: `No column matches "${intent.destination ?? ''}"` };

  return {
    action: 'move_task',
    data: {
      taskId: task.id,
      title: task.title,
      boardId: target.board.id,
      columnId: target.column.id
    },
    description: `Move "${task.title}" from ${boardName} → ${columnName} to ${target.board.name} → ${target.column.name}`
  };
}

const suggestList = (filter: CommandIntent['filter']): SuggestedAction => {
  const tomorrow = shiftDateKey(toJstDateKey(new Date()), 1);
  const views = {
    today: { path: '/', label: "today's agenda" },
    tomorrow: { path: `/?date=${tomorrow}`, label: "tomorrow's agenda" },
    all: { path: '/tasks', label: 'all tasks' }
  };
  const { path, label } = views[filter ?? 'all'];
  return { action: 'list_tasks', data: { path }, description: `Open ${label}` };
};

export async function suggestAction(
  intent: CommandIntent,
  context: SuggestionContext
): Promise<SuggestedAction | { problem: string } | null> {
  const { text, space } = context;

  switch (intent.action) {
    case 'create_task':
      return suggestTask(intent, context);
    case 'create_inbox_item': {
      const title = intent.content || intent.title || text;
      return {
        action: 'create_inbox_item',
        data: { title, space: space ?? intent.space },
        description: `Note will be added to inbox: "${title}"`
      };
    }
    case 'create_reminder':
      return suggestReminder(intent, text);
    case 'complete_task':
    case 'move_task':
      return suggestTaskChange(intent, context);
    case 'list_tasks':
      return suggestList(intent.filter);
    case 'start_pomodoro':
      return { action: intent.action, data: {}, description: 'Start the focus timer' };
    case 'stop_pomodoro':
      return { action: intent.action, data: {}, description: 'Pause the focus timer' };
    default:
      return null;
  }
}
