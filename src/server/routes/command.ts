import { Elysia, t } from 'elysia';
import { eq, and } from 'drizzle-orm';
import { withAuth } from '../auth/withAuth';
import { inboxItems, reminders, boards, columns, tasks } from '../../../drizzle/schema';
import { commandProcessor } from '../../mastra/agents/commandProcessor';
import { APP_TIMEZONE } from '../../shared/constants';
import type { Database } from '../db';
import {
  applyFollowUp,
  buildCommandPrompt,
  isSpace,
  loadCommandBoards,
  resolveCommandTarget,
  type CommandIntent,
  type Space
} from '../services/command-context';
import {
  completeMatch,
  findOpenTask,
  getTaskMatch,
  moveMatch,
  resolveMoveTarget
} from '../services/command-tasks';
import { setTimerRunning } from '../services/command-timer';
import { shiftDateKey, toJstDateKey } from '../../shared/utils/timezone';
import {
  announceCapturedTask,
  captureTaskValues,
  encodeCaptureDetails,
  parseCaptureDate,
  splitCaptureText,
  type CaptureDetails
} from '../utils/capture';
import { errorResponse, HTTPError } from '../utils/errors';
import { verifyColumnOwnership } from '../utils/ownership';
import { isColumnDone } from '../utils/taskCompletion';
import { wsManager } from '../websocket';

const PARSE_TIMEOUT_MS = 15_000;

const formatInJst = (date: Date) =>
  date.toLocaleString('en-US', {
    timeZone: APP_TIMEZONE,
    dateStyle: 'medium',
    timeStyle: 'short'
  });

function readCapture(data: Record<string, unknown>) {
  const { title, description, link } = splitCaptureText(String(data.title ?? ''));
  const captured = data as CaptureDetails;
  const details = {
    ...captured,
    description: [description, captured.description].filter(Boolean).join('\n\n'),
    link: captured.link || link
  };
  return { title, details };
}

async function addToBoard(
  db: Database,
  userId: string,
  columnId: string,
  data: Record<string, unknown>
) {
  const [column] = await db
    .select({ boardId: columns.boardId })
    .from(columns)
    .innerJoin(boards, eq(columns.boardId, boards.id))
    .where(and(eq(columns.id, columnId), eq(boards.userId, userId)));
  if (!column) return null;

  const { title, details } = readCapture(data);
  const [task] = await db
    .insert(tasks)
    .values({
      ...captureTaskValues(details),
      columnId,
      title,
      userId
    })
    .returning();

  await announceCapturedTask(db, task);
  return { task, boardId: column.boardId };
}

async function addToInbox(
  db: Database,
  userId: string,
  space: Space,
  data: Record<string, unknown>
) {
  const { title, details } = readCapture(data);
  const [item] = await db
    .insert(inboxItems)
    .values({
      title,
      description: encodeCaptureDetails(details),
      space,
      source: 'command',
      userId
    })
    .returning();

  wsManager.broadcastToUser(userId, { type: 'inbox-update', data: { userId, space } });
  return item;
}

export const commandRoutes = new Elysia({ prefix: '/command' })
  .use(withAuth())
  // Process a natural language command and return suggestion
  .post(
    '/',
    async ({ body, db, user }) => {
      const { command, conversationHistory = [] } = body;
      const space = isSpace(body.space) ? body.space : undefined;
      const previous = conversationHistory.at(-1)?.response;
      const notUnderstood = (description: string) =>
        previous
          ? { ...previous, description: 'That change was not understood', understood: false }
          : {
              action: 'create_inbox_item',
              data: { title: command, space },
              description,
              understood: false
            };

      try {
        const userBoards = await loadCommandBoards(db, user.id, space);
        const result = await commandProcessor.generate(
          [
            {
              role: 'user',
              content: buildCommandPrompt(command, userBoards, conversationHistory, space)
            }
          ],
          {
            abortSignal: AbortSignal.timeout(PARSE_TIMEOUT_MS),
            providerOptions: {
              google: {
                structuredOutputs: true
              }
            }
          }
        );

        // AI returns structured output via Zod schema
        let intent: CommandIntent | null = null;
        if (result.text) {
          // Strip markdown code blocks if present (defensive)
          const cleanedText = result.text
            .replace(/^```json\s*/i, '')
            .replace(/^```\s*/, '')
            .replace(/```\s*$/, '')
            .trim();

          try {
            intent = applyFollowUp(previous?.data, JSON.parse(cleanedText) as CommandIntent);
          } catch (parseError) {
            console.error('Command parsing: JSON parse failed', {
              error: parseError,
              rawText: result.text,
              cleanedText,
              command
            });
            // Fall through to return inbox item
            intent = null;
          }
        }

        if (!intent || intent.action === 'unknown') {
          console.log('Command parsing: Unknown action or failed to parse', { command, intent });
          return notUnderstood(
            'Could not understand command. Will be added to inbox for manual processing.'
          );
        }

        // Build response based on action
        switch (intent.action) {
          case 'create_task': {
            const target = resolveCommandTarget(userBoards, intent);
            const title = intent.title || command;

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
          }

          case 'create_inbox_item': {
            const title = intent.content || intent.title || command;
            return {
              action: 'create_inbox_item',
              data: { title, space: space ?? intent.space },
              description: `Note will be added to inbox: "${title}"`
            };
          }

          case 'create_reminder':
            const reminderTime =
              parseCaptureDate(intent.reminderTime) ?? new Date(Date.now() + 30 * 60 * 1000);

            return {
              action: 'create_reminder',
              data: {
                message: intent.message || command,
                reminderTime: reminderTime.toISOString()
              },
              description: `Reminder "${intent.message || command}" will be sent on ${formatInJst(reminderTime)}`
            };

          case 'complete_task':
          case 'move_task': {
            const reference = intent.taskRef || intent.title || '';
            const match = await findOpenTask(db, user.id, reference);
            if (!match) {
              return {
                action: 'create_inbox_item',
                data: { title: command, space },
                description: `No open task matches "${reference}". Will be added to inbox instead.`
              };
            }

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
            if (!target) {
              return {
                action: 'create_inbox_item',
                data: { title: command, space },
                description: `No column matches "${intent.destination ?? ''}". Will be added to inbox instead.`
              };
            }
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

          case 'list_tasks': {
            const tomorrow = shiftDateKey(toJstDateKey(new Date()), 1);
            const views = {
              today: { path: '/', label: "today's agenda" },
              tomorrow: { path: `/?date=${tomorrow}`, label: "tomorrow's agenda" },
              all: { path: '/tasks', label: 'all tasks' }
            };
            const { path, label } = views[intent.filter ?? 'all'];
            return { action: 'list_tasks', data: { path }, description: `Open ${label}` };
          }

          case 'start_pomodoro':
            return { action: intent.action, data: {}, description: 'Start the focus timer' };

          case 'stop_pomodoro':
            return { action: intent.action, data: {}, description: 'Pause the focus timer' };

          default:
            return notUnderstood('Will be added to inbox for processing');
        }
      } catch (error) {
        console.error('Command processing error:', error);
        return notUnderstood('Failed to parse command. Will be added to inbox.');
      }
    },
    {
      body: t.Object({
        command: t.String(),
        space: t.String(),
        conversationHistory: t.Optional(
          t.Array(
            t.Object({
              command: t.String(),
              response: t.Object({
                action: t.String(),
                data: t.Record(t.String(), t.Any())
              })
            })
          )
        )
      })
    }
  )
  // Execute the confirmed action
  .post(
    '/execute',
    async ({ body, db, user, set }) => {
      const { action, data, space: requestSpace } = body;

      const space = [data.space, requestSpace].find(isSpace) ?? 'work';

      try {
        switch (action) {
          case 'create_task':
            if (data.directToBoard && data.columnId) {
              const added = await addToBoard(db, user.id, String(data.columnId), data);
              if (!added) {
                set.status = 404;
                return errorResponse('Column not found');
              }
              return { success: true, data: added.task, boardId: added.boardId };
            }

            return {
              success: true,
              data: await addToInbox(db, user.id, space, data)
            };

          case 'create_inbox_item':
            return {
              success: true,
              data: await addToInbox(db, user.id, space, data)
            };

          case 'create_reminder':
            const [reminder] = await db
              .insert(reminders)
              .values({
                message: data.message as string,
                reminderTime:
                  parseCaptureDate(data.reminderTime) ?? new Date(Date.now() + 30 * 60 * 1000),
                userId: user.id,
                sent: false
              })
              .returning();

            return {
              success: true,
              data: reminder
            };

          case 'complete_task':
          case 'move_task': {
            const match = data.taskId
              ? await getTaskMatch(db, user.id, String(data.taskId))
              : await findOpenTask(db, user.id, String(data.taskRef ?? ''));
            if (!match) {
              set.status = 404;
              return errorResponse('Task not found');
            }

            if (action === 'move_task') {
              if (!(await verifyColumnOwnership(db, String(data.columnId), user.id))) {
                set.status = 404;
                return errorResponse('Column not found');
              }
              return { success: true, data: await moveMatch(db, match, String(data.columnId)) };
            }
            return { success: true, data: await completeMatch(db, match) };
          }

          case 'list_tasks':
            return { success: true, data: { path: data.path } };

          case 'start_pomodoro':
          case 'stop_pomodoro':
            return {
              success: true,
              data: await setTimerRunning(db, user.id, action === 'start_pomodoro')
            };

          default:
            set.status = 400;
            return errorResponse(`Unknown action: ${action}`);
        }
      } catch (error) {
        if (error instanceof HTTPError) {
          set.status = error.statusCode;
          return errorResponse(error.message);
        }
        console.error('Command execution error:', error);
        throw error;
      }
    },
    {
      body: t.Object({
        action: t.String(),
        data: t.Record(t.String(), t.Any()),
        space: t.String()
      })
    }
  );
