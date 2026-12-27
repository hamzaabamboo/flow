import { Elysia, t } from 'elysia';
import { eq, and, asc, inArray, ne } from 'drizzle-orm';
import { withAuth } from '../auth/withAuth';
import { boards, columns, tasks, subtasks } from '../../../drizzle/schema';
import { logger } from '../logger';
import { reconcileRecurringTasks } from '../services/recurrence-reconcile';
import {
  completeInstance,
  completeTask,
  findCompletionColumnId,
  findInstanceDate,
  findOpenInstance,
  isDoneColumn,
  syncTaskReminders
} from '../services/task-completion';
import {
  createTask,
  deleteTask,
  findDefaultColumnId,
  toDate,
  toSubtaskRows
} from '../services/task-records';
import { changeInstance, splitSeries, type TaskRow } from '../services/task-recurrence';
import {
  listTasks,
  taskFields,
  taskListQuery,
  withCompletionState,
  withSubtasks
} from '../services/task-list';
import { announceTaskChange, claimUnchanged, touchTask } from '../utils/task-activity';
import { HTTPError } from '../utils/errors';
import { verifyColumnOwnership, verifyTaskOwnership } from '../utils/ownership';
import { ifSent, normalizeCompletionDate, normalizeRecurringEndDate } from '../utils/task-dates';
import { isUuid } from '../utils/task-page';
import { instanceChangeBody, newTaskBody, taskChangesBody } from './task-bodies';

const withLink = <T extends TaskRow>(task: T) => ({ ...task, link: task.metadata?.link });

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
    async ({ body, db, user, set, credential }) => {
      const startColumnId = body.columnId || (await findDefaultColumnId(db, user.id, body.space));

      if (body.columnId && !(await verifyColumnOwnership(db, body.columnId, user.id))) {
        set.status = 404;
        return { error: 'Column not found' };
      }

      if (body.parentTaskId && !(await verifyTaskOwnership(db, body.parentTaskId, user.id))) {
        set.status = 404;
        return { error: 'Parent task not found' };
      }

      const isFinished = body.completed === true;
      const columnId =
        isFinished && !body.recurringPattern
          ? await findCompletionColumnId(db, startColumnId, true)
          : startColumnId;
      const { task: newTask, repeated } = await createTask(
        db,
        user.id,
        columnId,
        body,
        credential === 'api-token' && !body.allowDuplicate && !isFinished
      );
      if (repeated) return { ...withLink(newTask), repeated };

      if (isFinished && newTask.recurringPattern) await completeTask(db, newTask, true);
      await syncTaskReminders(db, newTask);
      announceTaskChange(user.id, newTask.id, 'created', newTask.columnId);

      return withLink(newTask);
    },
    {
      body: newTaskBody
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

      const dueDate = ifSent(body.dueDate, toDate);
      const recurringEndDate = ifSent(body.recurringEndDate, normalizeRecurringEndDate);
      const instanceDate = body.instanceDate && normalizeCompletionDate(body.instanceDate);
      const { recurringPattern = currentTask.recurringPattern } = body;
      let columnId = body.columnId ?? currentTask.columnId;
      let finished: { completed: boolean; date: string } | undefined;
      if (columnId !== currentTask.columnId) {
        if (!(await verifyColumnOwnership(db, columnId, user.id))) {
          set.status = 404;
          return { error: 'Column not found' };
        }
        if (recurringPattern && (await isDoneColumn(db, columnId))) {
          const openDate = instanceDate ?? (await findOpenInstance(db, currentTask));
          finished = { completed: true, date: await findInstanceDate(db, currentTask, openDate) };
          columnId = currentTask.columnId;
        }
      } else if (body.completed !== undefined) {
        if (currentTask.recurringPattern) {
          const date = await findInstanceDate(db, currentTask, instanceDate);
          finished = { completed: body.completed, date };
        } else {
          columnId = await findCompletionColumnId(db, columnId, body.completed);
        }
      }

      if (body.ifUpdatedAt) await claimUnchanged(db, currentTask.id, new Date(body.ifUpdatedAt));
      if (finished) {
        await completeInstance(db, currentTask, finished.completed, finished.date);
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
            dueDate,
            recurringPattern: body.recurringPattern === '' ? null : body.recurringPattern,
            recurringEndDate,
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
      announceTaskChange(user.id, updated.id, 'updated', updated.columnId);

      return withLink(updated);
    },
    {
      params: t.Object({ id: t.String() }),
      body: taskChangesBody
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

      announceTaskChange(user.id, task.id, 'updated', task.columnId);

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

      const deleted = await deleteTask(db, existing);

      announceTaskChange(user.id, deleted.id, 'deleted', deleted.columnId);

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
        announceTaskChange(user.id, '', 'updated', updated[0].columnId);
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

      const series = arriving.filter((task) => task.recurringPattern);
      const finished = series.length > 0 && (await isDoneColumn(db, columnId)) ? series : [];
      const completedDates = await Promise.all(
        finished.map(async (task) => ({
          title: task.title,
          instanceDate: await completeInstance(db, task, true, await findOpenInstance(db, task))
        }))
      );
      await Promise.all(finished.map((task) => touchTask(db, task.id)));
      const finishedIds = new Set(finished.map((task) => task.id));
      const arrivingIds = arriving.map((task) => task.id).filter((id) => !finishedIds.has(id));
      const taskOrder = taskIds.filter((id) => !finishedIds.has(id));

      const moved = await db.transaction(async (tx) => {
        await tx
          .update(columns)
          .set({ taskOrder, updatedAt: new Date() })
          .where(eq(columns.id, columnId));

        if (arrivingIds.length === 0) return [];
        return tx
          .update(tasks)
          .set({ columnId, updatedAt: new Date() })
          .where(inArray(tasks.id, arrivingIds))
          .returning();
      });

      await Promise.all([...moved, ...finished].map((task) => syncTaskReminders(db, task)));
      announceTaskChange(user.id, arriving[0]?.id ?? '', 'updated', columnId);

      return { success: true, taskOrder, completedDates };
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

      await touchTask(db, currentTask.id);
      await syncTaskReminders(db, currentTask);
      announceTaskChange(user.id, currentTask.id, 'updated', currentTask.columnId);
      return result;
    },
    {
      params: t.Object({ id: t.String(), date: t.String() }),
      body: instanceChangeBody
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
      announceTaskChange(user.id, newTask.id, 'created', newTask.columnId);

      return {
        previousTask: withLink(previousTask),
        newTask: withLink(newTask)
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
