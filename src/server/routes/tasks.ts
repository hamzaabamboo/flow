import { Elysia, t } from 'elysia';
import { eq, and, desc, asc, inArray, ne } from 'drizzle-orm';
import { withAuth } from '../auth/withAuth';
import {
  boards,
  columns,
  tasks,
  subtasks,
  pomodoroSessions,
  pomodoroActiveState
} from '../../../drizzle/schema';
import type { Database } from '../db';
import { logger } from '../logger';
import { reconcileRecurringTasks } from '../services/recurrence-reconcile';
import {
  completeTask,
  findCompletionColumnId,
  syncTaskReminders
} from '../services/task-completion';
import { changeInstance, setInstanceCompletion, splitSeries } from '../services/task-recurrence';
import {
  listTasks,
  taskFields,
  taskListQuery,
  withCompletionState,
  withSubtasks
} from '../services/task-list';
import { announceTaskChange } from '../utils/board-activity';
import { badRequest, HTTPError } from '../utils/errors';
import { verifyColumnOwnership, verifyTaskOwnership } from '../utils/ownership';
import { normalizeCompletionDate, normalizeRecurringEndDate } from '../utils/task-dates';
import { isUuid } from '../utils/task-page';
import { pickCaptureColumn, sortColumns } from '../../shared/utils/captureColumn';

const subtasksSchema = t.Array(
  t.Object({
    title: t.String(),
    completed: t.Optional(t.Boolean()),
    order: t.Optional(t.Number())
  })
);

const nullableString = t.Optional(t.Union([t.String(), t.Null()]));
const nullableNumber = t.Optional(t.Union([t.Number(), t.Null()]));

const toDate = (value?: string | null) => (value ? new Date(value) : null);

const toSubtaskRows = (taskId: string, items: typeof subtasksSchema.static) =>
  items.map((item, index) => ({
    taskId,
    title: item.title,
    completed: item.completed ?? false,
    order: item.order ?? index
  }));

async function findDefaultColumnId(db: Database, userId: string, space?: 'work' | 'personal') {
  const [board] = await db
    .select()
    .from(boards)
    .where(and(eq(boards.userId, userId), space ? eq(boards.space, space) : undefined))
    .orderBy(desc(boards.updatedAt))
    .limit(1);
  if (!board) throw badRequest('Create a board first.');

  const columnOrder = board.columnOrder as string[];
  const boardColumns = await db.select().from(columns).where(eq(columns.boardId, board.id));
  const column = pickCaptureColumn(sortColumns(boardColumns, columnOrder));
  if (column) return column.id;

  const [created] = await db
    .insert(columns)
    .values({ boardId: board.id, name: 'To Do', taskOrder: [] })
    .returning();
  await db
    .update(boards)
    .set({ columnOrder: [...columnOrder, created.id] })
    .where(eq(boards.id, board.id));
  return created.id;
}

export const tasksRoutes = new Elysia({ prefix: '/tasks' })
  .use(withAuth())
  .get('/', ({ query, db, user }) => listTasks(db, user.id, query), { query: taskListQuery })
  .get(
    '/column/:id',
    async ({ params, db, user }) => {
      const columnTasks = await db
        .select({
          task: tasks,
          columnName: columns.name
        })
        .from(tasks)
        .leftJoin(columns, eq(tasks.columnId, columns.id))
        .leftJoin(boards, eq(columns.boardId, boards.id))
        .where(
          and(eq(tasks.columnId, params.id), eq(tasks.userId, user.id), eq(boards.userId, user.id))
        )
        .orderBy(asc(tasks.createdAt));

      const rows = columnTasks.map((item) => ({ ...item.task, columnName: item.columnName }));

      return (await withSubtasks(db, rows)).map((task) =>
        withCompletionState({ ...task, link: task.metadata?.link })
      );
    },
    {
      params: t.Object({ id: t.String() })
    }
  )
  .get(
    '/:id',
    async ({ params, db, user, set }) => {
      const rows = await db
        .select(taskFields)
        .from(tasks)
        .leftJoin(columns, eq(tasks.columnId, columns.id))
        .leftJoin(boards, eq(columns.boardId, boards.id))
        .where(and(eq(tasks.id, params.id), eq(tasks.userId, user.id)));

      const [task] = await withSubtasks(db, rows);

      if (!task) {
        set.status = 404;
        return { error: 'Task not found' };
      }

      return withCompletionState({ ...task, link: task.metadata?.link });
    },
    {
      params: t.Object({ id: t.String() })
    }
  )
  .post(
    '/',
    async ({ body, db, user, set }) => {
      const metadata = body.link ? { link: body.link } : {};

      const columnId = body.columnId || (await findDefaultColumnId(db, user.id, body.space));

      if (body.columnId && !(await verifyColumnOwnership(db, body.columnId, user.id))) {
        set.status = 404;
        return { error: 'Column not found' };
      }

      if (body.parentTaskId && !(await verifyTaskOwnership(db, body.parentTaskId, user.id))) {
        set.status = 404;
        return { error: 'Parent task not found' };
      }

      const newTask = await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(tasks)
          .values({
            columnId,
            userId: user.id,
            title: body.title,
            description: body.description,
            priority: body.priority,
            dueDate: toDate(body.dueDate),
            labels: body.labels || [],
            recurringPattern: body.recurringPattern || null,
            recurringEndDate: normalizeRecurringEndDate(body.recurringEndDate),
            parentTaskId: body.parentTaskId,
            reminderMinutesBefore: body.reminderMinutesBefore,
            metadata
          })
          .returning();

        if (body.subtasks?.length) {
          await tx.insert(subtasks).values(toSubtaskRows(created.id, body.subtasks));
        }

        return created;
      });

      await syncTaskReminders(db, newTask);
      await announceTaskChange(db, user.id, newTask.id, 'created', [newTask.columnId]);

      return {
        ...newTask,
        link: newTask.metadata?.link
      };
    },
    {
      body: t.Object({
        columnId: t.Optional(t.String()),
        space: t.Optional(t.Union([t.Literal('work'), t.Literal('personal')])),
        title: t.String(),
        description: t.Optional(t.String()),
        dueDate: nullableString,
        priority: t.Optional(t.String()),
        completed: t.Optional(t.Boolean()),
        labels: t.Optional(t.Array(t.String())),
        subtasks: t.Optional(subtasksSchema),
        recurringPattern: nullableString,
        recurringEndDate: nullableString,
        parentTaskId: t.Optional(t.String()),
        reminderMinutesBefore: nullableNumber,
        link: nullableString
      })
    }
  )
  .patch(
    '/:id',
    async ({ params, body, db, user, set }) => {
      const [currentTask] = await db
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, params.id), eq(tasks.userId, user.id)));

      if (!currentTask) {
        set.status = 404;
        return { error: 'Task not found' };
      }

      let columnId = body.columnId ?? currentTask.columnId;
      if (columnId !== currentTask.columnId) {
        if (!(await verifyColumnOwnership(db, columnId, user.id))) {
          set.status = 404;
          return { error: 'Column not found' };
        }
      } else if (body.completed !== undefined) {
        if (currentTask.recurringPattern) {
          await setInstanceCompletion(
            db,
            currentTask,
            normalizeCompletionDate(body.instanceDate),
            body.completed
          );
        } else {
          columnId = await findCompletionColumnId(db, columnId, body.completed);
        }
      }

      const updated = await db.transaction(async (tx) => {
        const [saved] = await tx
          .update(tasks)
          .set({
            title: body.title,
            description: body.description,
            columnId: columnId === currentTask.columnId ? undefined : columnId,
            priority: body.priority,
            labels: body.labels,
            dueDate: body.dueDate === undefined ? undefined : toDate(body.dueDate),
            recurringPattern: body.recurringPattern === '' ? null : body.recurringPattern,
            recurringEndDate:
              body.recurringEndDate === undefined
                ? undefined
                : normalizeRecurringEndDate(body.recurringEndDate),
            reminderMinutesBefore: body.reminderMinutesBefore,
            metadata:
              body.link === undefined
                ? undefined
                : { ...currentTask.metadata, link: body.link || undefined },
            updatedAt: new Date()
          })
          .where(eq(tasks.id, currentTask.id))
          .returning();

        if (body.subtasks) {
          await tx.delete(subtasks).where(eq(subtasks.taskId, currentTask.id));
          if (body.subtasks.length > 0) {
            await tx.insert(subtasks).values(toSubtaskRows(currentTask.id, body.subtasks));
          }
        }

        return saved;
      });

      await syncTaskReminders(db, updated);
      await announceTaskChange(db, user.id, updated.id, 'updated', [
        updated.columnId,
        currentTask.columnId
      ]);

      return {
        ...updated,
        link: updated.metadata?.link
      };
    },
    {
      params: t.Object({ id: t.String() }),
      body: t.Object({
        columnId: t.Optional(t.String()),
        title: t.Optional(t.String()),
        description: t.Optional(t.String()),
        dueDate: nullableString,
        priority: t.Optional(t.String()),
        completed: t.Optional(t.Boolean()),
        labels: t.Optional(t.Array(t.String())),
        subtasks: t.Optional(subtasksSchema),
        recurringPattern: nullableString,
        recurringEndDate: nullableString,
        reminderMinutesBefore: nullableNumber,
        instanceDate: t.Optional(t.String()),
        link: nullableString
      })
    }
  )
  .post(
    '/:id/completion',
    async ({ params, body, db, user, set }) => {
      const [currentTask] = await db
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, params.id), eq(tasks.userId, user.id)));

      if (!currentTask) {
        set.status = 404;
        return { error: 'Task not found' };
      }

      const { completed } = body;
      const { task, instanceDate } = await completeTask(
        db,
        currentTask,
        completed,
        body.instanceDate
      );

      await announceTaskChange(db, user.id, task.id, 'updated', [task.columnId]);

      if (instanceDate) {
        return {
          success: true,
          recurring: true,
          taskId: task.id,
          columnId: task.columnId,
          completed,
          instanceDate
        };
      }

      return {
        success: true,
        recurring: false,
        task: {
          ...task,
          link: task.metadata?.link,
          completed,
          completionState: completed ? 'completed' : 'active'
        }
      };
    },
    {
      params: t.Object({ id: t.String() }),
      body: t.Object({
        completed: t.Boolean(),
        instanceDate: t.Optional(t.String())
      })
    }
  )
  .delete(
    '/:id',
    async ({ params, db, user, set }) => {
      const [existing] = await db
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, params.id), eq(tasks.userId, user.id)));

      if (!existing) {
        set.status = 404;
        return { error: 'Task not found' };
      }

      const [deleted] = await db.transaction(async (tx) => {
        await tx
          .update(pomodoroSessions)
          .set({ taskId: null })
          .where(and(eq(pomodoroSessions.taskId, params.id), eq(pomodoroSessions.userId, user.id)));

        await tx
          .update(pomodoroActiveState)
          .set({ taskId: null })
          .where(
            and(eq(pomodoroActiveState.taskId, params.id), eq(pomodoroActiveState.userId, user.id))
          );

        return tx
          .delete(tasks)
          .where(and(eq(tasks.id, params.id), eq(tasks.userId, user.id)))
          .returning();
      });

      await announceTaskChange(db, user.id, deleted.id, 'deleted', [deleted.columnId]);

      return deleted;
    },
    {
      params: t.Object({ id: t.String() })
    }
  )
  .post(
    '/bulk-complete',
    async ({ body, db, user }) => {
      const { completed = true } = body;
      const taskIds = [...new Set(body.taskIds)];
      const instanceDate = body.instanceDate && normalizeCompletionDate(body.instanceDate);

      if (taskIds.length === 0) {
        return { success: false, message: 'No task IDs provided', updated: [], failed: [] };
      }

      const ownTasks = await db
        .select()
        .from(tasks)
        .where(and(inArray(tasks.id, taskIds.filter(isUuid)), eq(tasks.userId, user.id)));

      const results = await Promise.allSettled(
        ownTasks.map((task) => completeTask(db, task, completed, instanceDate))
      );

      const updated = results.flatMap((result, index) => {
        if (result.status === 'fulfilled') return [result.value.task];
        logger.warn({ taskId: ownTasks[index].id, error: result.reason }, 'Task not completed');
        return [];
      });

      const ownIds = new Set(ownTasks.map((task) => task.id));
      const failed = [
        ...taskIds.filter((id) => !ownIds.has(id)).map((id) => ({ id, error: 'Task not found' })),
        ...results.flatMap((result, index) => {
          if (result.status === 'fulfilled') return [];
          const known = result.reason instanceof HTTPError;
          const error = known ? result.reason.message : 'Task could not be updated';
          return [{ id: ownTasks[index].id, error }];
        })
      ];

      if (updated.length > 0) {
        await announceTaskChange(
          db,
          user.id,
          '',
          'updated',
          updated.map((task) => task.columnId)
        );
      }

      return {
        success: true,
        message: `Successfully updated ${updated.length} of ${taskIds.length} tasks`,
        updated: updated.map(({ id, title, columnId }) => ({ id, title, columnId })),
        failed
      };
    },
    {
      body: t.Object({
        taskIds: t.Array(t.String()),
        completed: t.Optional(t.Boolean()),
        instanceDate: t.Optional(t.String())
      })
    }
  )
  .post(
    '/reorder',
    async ({ body, db, user, set }) => {
      const { columnId, taskIds } = body;

      if (!(await verifyColumnOwnership(db, columnId, user.id))) {
        set.status = 404;
        return { error: 'Column not found' };
      }

      const arriving = taskIds.length
        ? await db
            .select()
            .from(tasks)
            .where(
              and(
                inArray(tasks.id, taskIds),
                eq(tasks.userId, user.id),
                ne(tasks.columnId, columnId)
              )
            )
        : [];

      const moved = await db.transaction(async (tx) => {
        await tx
          .update(columns)
          .set({ taskOrder: taskIds, updatedAt: new Date() })
          .where(eq(columns.id, columnId));

        if (arriving.length === 0) return [];
        return tx
          .update(tasks)
          .set({ columnId, updatedAt: new Date() })
          .where(
            inArray(
              tasks.id,
              arriving.map((task) => task.id)
            )
          )
          .returning();
      });

      await Promise.all(moved.map((task) => syncTaskReminders(db, task)));
      await announceTaskChange(db, user.id, moved[0]?.id ?? '', 'updated', [
        columnId,
        ...arriving.map((task) => task.columnId)
      ]);

      return { success: true, taskOrder: taskIds };
    },
    {
      body: t.Object({
        columnId: t.String(),
        taskIds: t.Array(t.String())
      })
    }
  )
  .put(
    '/:id/instances/:date',
    async ({ params, body, db, user, set }) => {
      const [currentTask] = await db
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, params.id), eq(tasks.userId, user.id)));

      if (!currentTask) {
        set.status = 404;
        return { error: 'Task not found' };
      }

      if (body.action === 'move' && !body.movedTo) {
        set.status = 400;
        return { error: 'movedTo is required for action=move' };
      }

      const result = await changeInstance(
        db,
        currentTask,
        normalizeCompletionDate(params.date),
        body
      );

      await announceTaskChange(db, user.id, currentTask.id, 'updated', [currentTask.columnId]);
      return result;
    },
    {
      params: t.Object({ id: t.String(), date: t.String() }),
      body: t.Object({
        action: t.Union([
          t.Literal('skip'),
          t.Literal('move'),
          t.Literal('override'),
          t.Literal('restore'),
          t.Literal('complete')
        ]),
        movedTo: t.Optional(t.String()),
        titleOverride: t.Optional(t.Union([t.String(), t.Null()])),
        descriptionOverride: t.Optional(t.Union([t.String(), t.Null()])),
        linkOverride: t.Optional(t.Union([t.String(), t.Null()])),
        note: t.Optional(t.Union([t.String(), t.Null()])),
        completed: t.Optional(t.Boolean())
      })
    }
  )
  .post(
    '/:id/split',
    async ({ params, body, db, user, set }) => {
      const [currentTask] = await db
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, params.id), eq(tasks.userId, user.id)));

      if (!currentTask) {
        set.status = 404;
        return { error: 'Task not found' };
      }

      if (!currentTask.recurringPattern) {
        set.status = 400;
        return { error: 'Cannot split a non-recurring task' };
      }

      const { previousTask, newTask } = await splitSeries(
        db,
        currentTask,
        normalizeCompletionDate(body.effectiveDate),
        body
      );

      await syncTaskReminders(db, previousTask);
      if (newTask.id !== previousTask.id) await syncTaskReminders(db, newTask);
      await announceTaskChange(db, user.id, newTask.id, 'created', [newTask.columnId]);

      return {
        previousTask: { ...previousTask, link: previousTask.metadata?.link },
        newTask: { ...newTask, link: newTask.metadata?.link }
      };
    },
    {
      params: t.Object({ id: t.String() }),
      body: t.Object({
        effectiveDate: t.String(),
        newDueDate: t.Optional(t.String()),
        newPattern: t.Optional(t.String()),
        newEndDate: t.Optional(t.Union([t.String(), t.Null()])),
        title: t.Optional(t.String()),
        description: t.Optional(t.String())
      })
    }
  )
  .post('/reconcile', ({ body, db, user }) => reconcileRecurringTasks(db, user.id, body), {
    body: t.Object({
      mode: t.Optional(t.Union([t.Literal('dry_run'), t.Literal('apply')])),
      space: t.Optional(t.String()),
      staleDays: t.Optional(t.Number()),
      maxOverduePerTask: t.Optional(t.Number()),
      findingIds: t.Optional(t.Array(t.String()))
    })
  });
