import { Elysia, t } from 'elysia';
import { eq, and, or, sql, ilike, desc, asc } from 'drizzle-orm';
import { withAuth } from '../auth/withAuth';
import {
  boards,
  columns,
  tasks,
  subtasks,
  taskCompletions,
  taskRecurrenceExceptions,
  pomodoroSessions,
  pomodoroActiveState
} from '../../../drizzle/schema';
import { wsManager } from '../websocket';
import { ReminderSyncService } from '../services/reminder-sync';
import { getTaskCompletionState, resolveCompletionColumnId } from '../utils/taskCompletion';
import {
  resolveRecurringInstances,
  buildExceptionsMap,
  isSeriesEndedBy,
  type RecurrenceExceptionRecord
} from '../utils/recurring';
import { nowInJst, getJstDateComponents, createJstDate } from '../../shared/utils/timezone';

function normalizeRecurringEndDate(value?: string | null): Date | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    return createJstDate(year, month, day, 23, 59, 59);
  }
  return new Date(value);
}

function getTodayJstDateString() {
  const now = nowInJst();
  const { year, month, day } = getJstDateComponents(now);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function normalizeCompletionDate(instanceDate?: string) {
  if (!instanceDate) return getTodayJstDateString();
  if (/^\d{4}-\d{2}-\d{2}$/.test(instanceDate)) return instanceDate;

  const parsed = new Date(instanceDate);
  if (Number.isNaN(parsed.getTime())) {
    return getTodayJstDateString();
  }

  const { year, month, day } = getJstDateComponents(parsed);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function withCompletionState<T extends { columnName?: string | null; completed?: boolean | null }>(
  task: T
) {
  const completed = getTaskCompletionState(task);
  return {
    ...task,
    completed,
    completionState: completed ? 'completed' : 'active'
  };
}

export const tasksRoutes = new Elysia({ prefix: '/tasks' })
  .use(withAuth())
  .get(
    '/',
    async ({ query, db, user }) => {
      // Build where conditions
      const conditions = [eq(tasks.userId, user.id)];

      // Space filter
      if (query.space && query.space !== 'all') {
        conditions.push(eq(boards.space, query.space as 'work' | 'personal'));
      }

      // Search filter
      if (query.search) {
        conditions.push(
          or(
            ilike(tasks.title, `%${query.search}%`),
            ilike(tasks.description, `%${query.search}%`)
          )!
        );
      }

      // Priority filter
      if (query.priority) {
        conditions.push(eq(tasks.priority, query.priority));
      }

      // Label filter
      if (query.label) {
        conditions.push(sql`${tasks.labels}::jsonb @> ${JSON.stringify([query.label])}::jsonb`);
      }

      // Due date filter
      if (query.dueBefore) {
        conditions.push(sql`${tasks.dueDate} <= ${new Date(query.dueBefore)}`);
      }
      if (query.dueAfter) {
        conditions.push(sql`${tasks.dueDate} >= ${new Date(query.dueAfter)}`);
      }

      // Build order by
      let orderByClause;
      switch (query.sortBy) {
        case 'priority':
          orderByClause = [
            sql`CASE
              WHEN ${tasks.priority} = 'urgent' THEN 1
              WHEN ${tasks.priority} = 'high' THEN 2
              WHEN ${tasks.priority} = 'medium' THEN 3
              WHEN ${tasks.priority} = 'low' THEN 4
              ELSE 5
            END`,
            tasks.createdAt
          ];
          break;
        case 'dueDate':
          orderByClause = [tasks.dueDate, tasks.createdAt];
          break;
        case 'createdAt':
          orderByClause =
            query.sortOrder === 'asc' ? [asc(tasks.createdAt)] : [desc(tasks.createdAt)];
          break;
        case 'updatedAt':
        default:
          orderByClause =
            query.sortOrder === 'asc' ? [asc(tasks.updatedAt)] : [desc(tasks.updatedAt)];
          break;
      }

      const userTasksRaw = await db
        .select({
          id: tasks.id,
          title: tasks.title,
          description: tasks.description,
          dueDate: tasks.dueDate,
          priority: tasks.priority,
          columnId: tasks.columnId,
          labels: tasks.labels,
          recurringPattern: tasks.recurringPattern,
          recurringEndDate: tasks.recurringEndDate,
          parentTaskId: tasks.parentTaskId,
          metadata: tasks.metadata,
          createdAt: tasks.createdAt,
          updatedAt: tasks.updatedAt,
          columnName: columns.name,
          boardName: boards.name,
          boardId: boards.id,
          boardSpace: boards.space
        })
        .from(tasks)
        .leftJoin(columns, eq(tasks.columnId, columns.id))
        .leftJoin(boards, eq(columns.boardId, boards.id))
        .where(and(...conditions))
        .orderBy(...orderByClause);

      const userTasks = userTasksRaw.map((task) =>
        withCompletionState({
          ...task,
          link: task.metadata?.link
        })
      );

      if (query.completed === 'true' || query.completed === 'false') {
        const completed = query.completed === 'true';
        return userTasks.filter((task) => task.completed === completed);
      }

      return userTasks;
    },
    {
      query: t.Object({
        space: t.Optional(t.String()),
        search: t.Optional(t.String()),
        priority: t.Optional(t.String()),
        label: t.Optional(t.String()),
        dueBefore: t.Optional(t.String()),
        dueAfter: t.Optional(t.String()),
        completed: t.Optional(t.String()),
        sortBy: t.Optional(t.String()),
        sortOrder: t.Optional(t.String())
      })
    }
  )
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
        );

      return columnTasks.map((item) =>
        withCompletionState({
          ...item.task,
          columnName: item.columnName,
          link: item.task.metadata?.link
        })
      );
    },
    {
      params: t.Object({ id: t.String() })
    }
  )
  .get(
    '/:id',
    async ({ params, db, user, set }) => {
      const [task] = await db
        .select({
          id: tasks.id,
          title: tasks.title,
          description: tasks.description,
          dueDate: tasks.dueDate,
          priority: tasks.priority,
          columnId: tasks.columnId,
          labels: tasks.labels,
          recurringPattern: tasks.recurringPattern,
          recurringEndDate: tasks.recurringEndDate,
          parentTaskId: tasks.parentTaskId,
          metadata: tasks.metadata,
          createdAt: tasks.createdAt,
          updatedAt: tasks.updatedAt,
          columnName: columns.name,
          boardName: boards.name,
          boardId: boards.id,
          boardSpace: boards.space,
          noteId: tasks.noteId
        })
        .from(tasks)
        .leftJoin(columns, eq(tasks.columnId, columns.id))
        .leftJoin(boards, eq(columns.boardId, boards.id))
        .where(and(eq(tasks.id, params.id), eq(tasks.userId, user.id)));

      if (!task) {
        set.status = 404;
        return { error: 'Task not found' };
      }

      // Fetch subtasks
      const taskSubtasks = await db
        .select()
        .from(subtasks)
        .where(eq(subtasks.taskId, task.id))
        .orderBy(asc(subtasks.order));

      return withCompletionState({
        ...task,
        subtasks: taskSubtasks,
        link: task.metadata?.link
      });
    },
    {
      params: t.Object({ id: t.String() })
    }
  )
  .post(
    '/',
    async ({ body, db, user }) => {
      const metadata = body.link ? { link: body.link } : {};

      // If no columnId provided, find or create a default column
      let columnId = body.columnId;
      if (!columnId) {
        // Find user's first board in the current space (assuming we have space in body or use default)
        const userBoards = await db
          .select()
          .from(boards)
          .where(eq(boards.userId, user.id))
          .limit(1);

        if (userBoards.length === 0) {
          throw new Error('No boards found. Please create a board first.');
        }

        // Find or create a "To Do" column in the first board
        const [defaultColumn] = await db
          .select()
          .from(columns)
          .where(and(eq(columns.boardId, userBoards[0].id), eq(columns.name, 'To Do')))
          .limit(1);

        if (!defaultColumn) {
          // Create a default "To Do" column
          const [newColumn] = await db
            .insert(columns)
            .values({
              boardId: userBoards[0].id,
              name: 'To Do',
              position: 0,
              taskOrder: []
            })
            .returning();
          columnId = newColumn.id;
        } else {
          columnId = defaultColumn.id;
        }
      }

      const [newTask] = await db
        .insert(tasks)
        .values({
          ...body,
          columnId,
          userId: user.id,
          priority: body.priority as 'low' | 'medium' | 'high' | 'urgent',
          dueDate: body.dueDate ? new Date(body.dueDate) : null,
          labels: body.labels || [],
          recurringPattern: body.recurringPattern,
          recurringEndDate: normalizeRecurringEndDate(body.recurringEndDate),
          parentTaskId: body.parentTaskId,
          reminderMinutesBefore: body.reminderMinutesBefore,
          metadata
        })
        .returning();

      // Auto-create reminder using sync service
      const reminderSync = new ReminderSyncService(db);
      await reminderSync.syncReminders({
        userId: user.id,
        taskId: newTask.id,
        taskTitle: newTask.title,
        columnId: newTask.columnId,
        dueDate: newTask.dueDate,
        reminderOverride: body.reminderMinutesBefore
      });

      // Broadcast task creation
      wsManager.broadcastTaskUpdate(newTask.id, newTask.columnId, 'created');

      return {
        ...newTask,
        link: newTask.metadata?.link
      };
    },
    {
      body: t.Object({
        columnId: t.Optional(t.String()),
        title: t.String(),
        description: t.Optional(t.String()),
        dueDate: t.Optional(t.String()),
        priority: t.Optional(t.String()),
        completed: t.Optional(t.Boolean()),
        labels: t.Optional(t.Array(t.String())),
        subtasks: t.Optional(
          t.Array(
            t.Object({
              title: t.String(),
              completed: t.Optional(t.Boolean()),
              order: t.Optional(t.Number())
            })
          )
        ),
        recurringPattern: t.Optional(t.Union([t.String(), t.Null()])),
        recurringEndDate: t.Optional(t.Union([t.String(), t.Null()])),
        parentTaskId: t.Optional(t.String()),
        reminderMinutesBefore: t.Optional(t.Number()),
        link: t.Optional(t.String())
      })
    }
  )
  .patch(
    '/:id',
    async ({ params, body, db, user }) => {
      // First, get the current task to check if it's recurring
      const [currentTask] = await db.select().from(tasks).where(eq(tasks.id, params.id));

      if (!currentTask) throw new Error('Task not found');

      const updateData: Record<string, unknown> = {
        updatedAt: new Date()
      };

      // Handle specific field updates
      if (body.title !== undefined) updateData.title = body.title;
      if (body.description !== undefined) updateData.description = body.description;
      if (body.columnId !== undefined) updateData.columnId = body.columnId;
      if (body.priority !== undefined) updateData.priority = body.priority;

      // Handle completion toggle with recurring-safe semantics
      if (body.completed !== undefined) {
        if (currentTask.recurringPattern) {
          const completionDate = normalizeCompletionDate(body.instanceDate);

          if (body.completed === true) {
            const existing = await db
              .select()
              .from(taskCompletions)
              .where(
                and(
                  eq(taskCompletions.taskId, params.id),
                  eq(taskCompletions.completedDate, completionDate)
                )
              );

            if (existing.length === 0) {
              await db.insert(taskCompletions).values({
                taskId: params.id,
                completedDate: completionDate,
                userId: user.id
              });
            }
          } else {
            await db
              .delete(taskCompletions)
              .where(
                and(
                  eq(taskCompletions.taskId, params.id),
                  eq(taskCompletions.completedDate, completionDate)
                )
              );
          }
        } else {
          const [currentColumn] = await db
            .select()
            .from(columns)
            .where(eq(columns.id, currentTask.columnId));

          if (currentColumn) {
            const boardColumns = await db
              .select({ id: columns.id, name: columns.name })
              .from(columns)
              .where(eq(columns.boardId, currentColumn.boardId));

            updateData.columnId = resolveCompletionColumnId(
              boardColumns,
              body.completed,
              currentTask.columnId
            );
          }
        }
      }
      if (body.labels !== undefined) updateData.labels = body.labels;
      if (body.recurringPattern !== undefined) updateData.recurringPattern = body.recurringPattern;
      if (body.recurringEndDate !== undefined)
        updateData.recurringEndDate = normalizeRecurringEndDate(body.recurringEndDate);
      if (body.dueDate !== undefined) {
        updateData.dueDate = body.dueDate ? new Date(body.dueDate) : null;
      }
      if (body.link !== undefined) {
        updateData.metadata = { ...currentTask.metadata, link: body.link };
      }

      const [updated] = await db
        .update(tasks)
        .set(updateData)
        .where(eq(tasks.id, params.id))
        .returning();

      // Handle subtasks separately (foreign key relation)
      if (body.subtasks !== undefined) {
        // Delete existing subtasks
        await db.delete(subtasks).where(eq(subtasks.taskId, params.id));

        // Insert new subtasks
        if (Array.isArray(body.subtasks) && body.subtasks.length > 0) {
          await db.insert(subtasks).values(
            body.subtasks.map(
              (subtask: { title: string; completed?: boolean; order?: number }, index: number) => ({
                taskId: params.id,
                title: subtask.title,
                completed: subtask.completed ?? false,
                order: subtask.order ?? index
              })
            )
          );
        }
      }

      // Sync reminders when task changes
      const reminderSync = new ReminderSyncService(db);
      await reminderSync.syncReminders({
        userId: user.id,
        taskId: updated.id,
        taskTitle: updated.title,
        columnId: updated.columnId,
        dueDate: updated.dueDate,
        reminderOverride: body.reminderMinutesBefore ?? updated.reminderMinutesBefore
      });

      // Broadcast task update
      wsManager.broadcastTaskUpdate(updated.id, updated.columnId, 'updated');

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
        dueDate: t.Optional(t.String()),
        priority: t.Optional(t.String()),
        completed: t.Optional(t.Boolean()),
        labels: t.Optional(t.Array(t.String())),
        subtasks: t.Optional(
          t.Array(
            t.Object({
              title: t.String(),
              completed: t.Optional(t.Boolean()),
              order: t.Optional(t.Number())
            })
          )
        ),
        recurringPattern: t.Optional(t.Union([t.String(), t.Null()])),
        recurringEndDate: t.Optional(t.Union([t.String(), t.Null()])),
        reminderMinutesBefore: t.Optional(t.Number()),
        instanceDate: t.Optional(t.String()),
        link: t.Optional(t.String())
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

      if (currentTask.recurringPattern) {
        const completionDate = normalizeCompletionDate(body.instanceDate);

        if (body.completed) {
          const existing = await db
            .select()
            .from(taskCompletions)
            .where(
              and(
                eq(taskCompletions.taskId, currentTask.id),
                eq(taskCompletions.completedDate, completionDate)
              )
            );

          if (existing.length === 0) {
            await db.insert(taskCompletions).values({
              taskId: currentTask.id,
              completedDate: completionDate,
              userId: user.id
            });
          }
        } else {
          await db
            .delete(taskCompletions)
            .where(
              and(
                eq(taskCompletions.taskId, currentTask.id),
                eq(taskCompletions.completedDate, completionDate)
              )
            );
        }

        wsManager.broadcastTaskUpdate(currentTask.id, currentTask.columnId, 'updated');
        return {
          success: true,
          recurring: true,
          taskId: currentTask.id,
          columnId: currentTask.columnId,
          completed: body.completed,
          instanceDate: completionDate
        };
      }

      const [currentColumn] = await db
        .select()
        .from(columns)
        .where(eq(columns.id, currentTask.columnId));

      if (!currentColumn) {
        set.status = 400;
        return { error: 'Task column not found' };
      }

      const boardColumns = await db
        .select({ id: columns.id, name: columns.name })
        .from(columns)
        .where(eq(columns.boardId, currentColumn.boardId));

      const targetColumnId = resolveCompletionColumnId(
        boardColumns,
        body.completed,
        currentTask.columnId
      );

      const [updated] = await db
        .update(tasks)
        .set({
          columnId: targetColumnId,
          updatedAt: new Date()
        })
        .where(eq(tasks.id, currentTask.id))
        .returning();

      const reminderSync = new ReminderSyncService(db);
      await reminderSync.syncReminders({
        userId: user.id,
        taskId: updated.id,
        taskTitle: updated.title,
        columnId: updated.columnId,
        dueDate: updated.dueDate
      });

      wsManager.broadcastTaskUpdate(updated.id, updated.columnId, 'updated');

      return {
        success: true,
        recurring: false,
        task: {
          ...updated,
          link: updated.metadata?.link,
          completed: body.completed,
          completionState: body.completed ? 'completed' : 'active'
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

      // Broadcast task deletion
      wsManager.broadcastTaskUpdate(deleted.id, deleted.columnId, 'deleted');

      return deleted;
    },
    {
      params: t.Object({ id: t.String() })
    }
  )
  .post(
    '/bulk-complete',
    async ({ body, db, user }) => {
      const { taskIds, completed = true, instanceDate } = body;

      if (!taskIds || taskIds.length === 0) {
        return { success: false, message: 'No task IDs provided', updated: [] };
      }

      // Process tasks in parallel using Promise.all
      const results = await Promise.all(
        taskIds.map(async (taskId) => {
          try {
            // Get the current task
            const [currentTask] = await db
              .select()
              .from(tasks)
              .where(and(eq(tasks.id, taskId), eq(tasks.userId, user.id)));

            if (!currentTask) {
              console.warn(`Task ${taskId} not found or not owned by user`);
              return null;
            }

            if (currentTask.recurringPattern) {
              const completionDate = normalizeCompletionDate(instanceDate);
              if (completed) {
                const existing = await db
                  .select()
                  .from(taskCompletions)
                  .where(
                    and(
                      eq(taskCompletions.taskId, taskId),
                      eq(taskCompletions.completedDate, completionDate)
                    )
                  );

                if (existing.length === 0) {
                  await db.insert(taskCompletions).values({
                    taskId,
                    completedDate: completionDate,
                    userId: user.id
                  });
                }
              } else {
                await db
                  .delete(taskCompletions)
                  .where(
                    and(
                      eq(taskCompletions.taskId, taskId),
                      eq(taskCompletions.completedDate, completionDate)
                    )
                  );
              }

              wsManager.broadcastTaskUpdate(taskId, currentTask.columnId, 'updated');
              return {
                ...currentTask,
                instanceDate: completionDate,
                completed
              };
            }

            const [currentColumn] = await db
              .select()
              .from(columns)
              .where(eq(columns.id, currentTask.columnId));

            if (!currentColumn) {
              console.warn(`Column ${currentTask.columnId} not found for task ${taskId}`);
              return null;
            }

            const boardColumns = await db
              .select({ id: columns.id, name: columns.name })
              .from(columns)
              .where(eq(columns.boardId, currentColumn.boardId));

            const targetColumnId = resolveCompletionColumnId(
              boardColumns,
              completed,
              currentTask.columnId
            );

            const [updated] = await db
              .update(tasks)
              .set({
                columnId: targetColumnId,
                updatedAt: new Date()
              })
              .where(eq(tasks.id, taskId))
              .returning();

            // Broadcast task update
            wsManager.broadcastTaskUpdate(updated.id, updated.columnId, 'updated');

            return updated;
          } catch (error) {
            console.error(`Error updating task ${taskId}:`, error);
            return null;
          }
        })
      );

      const updatedTasks = results.filter((task) => task !== null);

      return {
        success: true,
        message: `Successfully updated ${updatedTasks.length} of ${taskIds.length} tasks`,
        updated: updatedTasks.map((task) => ({
          id: task.id,
          title: task.title,
          columnId: task.columnId
        }))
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
    async ({ body, db, user }) => {
      const { columnId, taskIds } = body;

      // Verify user owns the column
      const [column] = await db
        .select()
        .from(columns)
        .leftJoin(boards, eq(columns.boardId, boards.id))
        .where(and(eq(columns.id, columnId), eq(boards.userId, user.id)));

      if (!column) throw new Error('Column not found');

      // Update the column's task order
      await db.update(columns).set({ taskOrder: taskIds }).where(eq(columns.id, columnId));

      // Broadcast task reorder
      wsManager.broadcastTaskUpdate('', columnId, 'updated');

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

      const instanceDate = normalizeCompletionDate(params.date);

      if (body.action === 'complete') {
        const completed = body.completed ?? true;
        if (completed) {
          const existing = await db
            .select()
            .from(taskCompletions)
            .where(
              and(
                eq(taskCompletions.taskId, currentTask.id),
                eq(taskCompletions.completedDate, instanceDate)
              )
            );
          if (existing.length === 0) {
            await db.insert(taskCompletions).values({
              taskId: currentTask.id,
              completedDate: instanceDate,
              userId: user.id
            });
          }
        } else {
          await db
            .delete(taskCompletions)
            .where(
              and(
                eq(taskCompletions.taskId, currentTask.id),
                eq(taskCompletions.completedDate, instanceDate)
              )
            );
        }

        wsManager.broadcastTaskUpdate(currentTask.id, currentTask.columnId, 'updated');
        return {
          success: true,
          action: 'complete',
          taskId: currentTask.id,
          instanceDate,
          completed
        };
      }

      if (body.action === 'restore') {
        await db
          .delete(taskRecurrenceExceptions)
          .where(
            and(
              eq(taskRecurrenceExceptions.taskId, currentTask.id),
              eq(taskRecurrenceExceptions.userId, user.id),
              eq(taskRecurrenceExceptions.instanceDate, instanceDate)
            )
          );
        wsManager.broadcastTaskUpdate(currentTask.id, currentTask.columnId, 'updated');
        return { success: true, action: 'restore', taskId: currentTask.id, instanceDate };
      }

      if (body.action === 'move' && !body.movedTo) {
        set.status = 400;
        return { error: 'movedTo is required for action=move' };
      }

      const movedToDate = body.movedTo
        ? /^\d{4}-\d{2}-\d{2}$/.test(body.movedTo)
          ? createJstDate(
              Number(body.movedTo.slice(0, 4)),
              Number(body.movedTo.slice(5, 7)),
              Number(body.movedTo.slice(8, 10)),
              currentTask.dueDate ? getJstDateComponents(currentTask.dueDate).hours : 0,
              currentTask.dueDate ? getJstDateComponents(currentTask.dueDate).minutes : 0,
              0
            )
          : new Date(body.movedTo)
        : null;

      const [existingExc] = await db
        .select()
        .from(taskRecurrenceExceptions)
        .where(
          and(
            eq(taskRecurrenceExceptions.taskId, currentTask.id),
            eq(taskRecurrenceExceptions.instanceDate, instanceDate)
          )
        );

      const values = {
        kind: body.action,
        movedTo: body.action === 'move' ? movedToDate : null,
        titleOverride: body.titleOverride ?? null,
        descriptionOverride: body.descriptionOverride ?? null,
        linkOverride: body.linkOverride ?? null,
        note: body.note ?? null,
        updatedAt: new Date()
      };

      let exception;
      if (existingExc) {
        [exception] = await db
          .update(taskRecurrenceExceptions)
          .set(values)
          .where(eq(taskRecurrenceExceptions.id, existingExc.id))
          .returning();
      } else {
        [exception] = await db
          .insert(taskRecurrenceExceptions)
          .values({
            taskId: currentTask.id,
            userId: user.id,
            instanceDate,
            ...values
          })
          .returning();
      }

      wsManager.broadcastTaskUpdate(currentTask.id, currentTask.columnId, 'updated');
      return { success: true, action: body.action, exception };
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

      const effectiveDateStr = normalizeCompletionDate(body.effectiveDate);
      const [effY, effM, effD] = effectiveDateStr.split('-').map(Number);
      const dayBefore = new Date(Date.UTC(effY, effM - 1, effD - 1));
      const oldEndDate = createJstDate(
        dayBefore.getUTCFullYear(),
        dayBefore.getUTCMonth() + 1,
        dayBefore.getUTCDate(),
        23,
        59,
        59
      );

      const newDueDate = body.newDueDate
        ? /^\d{4}-\d{2}-\d{2}$/.test(body.newDueDate)
          ? createJstDate(
              Number(body.newDueDate.slice(0, 4)),
              Number(body.newDueDate.slice(5, 7)),
              Number(body.newDueDate.slice(8, 10)),
              currentTask.dueDate ? getJstDateComponents(currentTask.dueDate).hours : 0,
              currentTask.dueDate ? getJstDateComponents(currentTask.dueDate).minutes : 0,
              0
            )
          : new Date(body.newDueDate)
        : createJstDate(
            effY,
            effM,
            effD,
            currentTask.dueDate ? getJstDateComponents(currentTask.dueDate).hours : 0,
            currentTask.dueDate ? getJstDateComponents(currentTask.dueDate).minutes : 0,
            0
          );

      const result = await db.transaction(async (tx) => {
        const [previousTask] = await tx
          .update(tasks)
          .set({
            recurringEndDate: oldEndDate,
            updatedAt: new Date()
          })
          .where(eq(tasks.id, currentTask.id))
          .returning();

        const [newTask] = await tx
          .insert(tasks)
          .values({
            columnId: currentTask.columnId,
            userId: user.id,
            title: body.title ?? currentTask.title,
            description: body.description ?? currentTask.description,
            dueDate: newDueDate,
            priority: currentTask.priority,
            labels: currentTask.labels ?? [],
            recurringPattern: body.newPattern ?? currentTask.recurringPattern,
            recurringEndDate: normalizeRecurringEndDate(body.newEndDate),
            parentTaskId: currentTask.id,
            reminderMinutesBefore: currentTask.reminderMinutesBefore,
            metadata: currentTask.metadata ?? {}
          })
          .returning();

        return { previousTask, newTask };
      });

      wsManager.broadcastTaskUpdate(
        result.previousTask.id,
        result.previousTask.columnId,
        'updated'
      );
      wsManager.broadcastTaskUpdate(result.newTask.id, result.newTask.columnId, 'created');

      return {
        previousTask: { ...result.previousTask, link: result.previousTask.metadata?.link },
        newTask: { ...result.newTask, link: result.newTask.metadata?.link }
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
  .post(
    '/reconcile',
    async ({ body, db, user }) => {
      const mode = body.mode ?? 'dry_run';
      const staleDays = body.staleDays ?? 30;
      const maxOverduePerTask = body.maxOverduePerTask ?? 3;
      const now = new Date();
      const todayJst = getTodayJstDateString();
      const [ty, tm, td] = todayJst.split('-').map(Number);
      const todayStartJst = createJstDate(ty, tm, td, 0, 0, 0);
      const lookbackStart = new Date(todayStartJst.getTime() - 30 * 24 * 60 * 60 * 1000);

      const conditions = [eq(tasks.userId, user.id)];
      if (body.space && body.space !== 'all') {
        conditions.push(eq(boards.space, body.space as 'work' | 'personal'));
      }

      const allTasks = await db
        .select({
          id: tasks.id,
          title: tasks.title,
          description: tasks.description,
          dueDate: tasks.dueDate,
          priority: tasks.priority,
          columnId: tasks.columnId,
          labels: tasks.labels,
          recurringPattern: tasks.recurringPattern,
          recurringEndDate: tasks.recurringEndDate,
          parentTaskId: tasks.parentTaskId,
          metadata: tasks.metadata,
          createdAt: tasks.createdAt,
          updatedAt: tasks.updatedAt,
          columnName: columns.name,
          boardName: boards.name,
          boardId: boards.id,
          space: boards.space
        })
        .from(tasks)
        .leftJoin(columns, eq(tasks.columnId, columns.id))
        .leftJoin(boards, eq(columns.boardId, boards.id))
        .where(and(...conditions));

      const recurringTasks = allTasks.filter((item) => Boolean(item.recurringPattern));
      const completions = await db
        .select()
        .from(taskCompletions)
        .where(eq(taskCompletions.userId, user.id));
      const exceptions = await db
        .select()
        .from(taskRecurrenceExceptions)
        .where(eq(taskRecurrenceExceptions.userId, user.id));

      const completionMap = new Map<string, Set<string>>();
      const completionCounts = new Map<string, number>();
      for (const comp of completions) {
        if (!completionMap.has(comp.taskId)) completionMap.set(comp.taskId, new Set());
        completionMap.get(comp.taskId)!.add(comp.completedDate);
        const dupKey = `${comp.taskId}|${comp.completedDate}`;
        completionCounts.set(dupKey, (completionCounts.get(dupKey) ?? 0) + 1);
      }

      const exceptionsMap = buildExceptionsMap(
        exceptions.map(
          (exc): RecurrenceExceptionRecord => ({
            taskId: exc.taskId,
            instanceDate: exc.instanceDate,
            kind: exc.kind,
            movedTo: exc.movedTo,
            titleOverride: exc.titleOverride,
            descriptionOverride: exc.descriptionOverride,
            linkOverride: exc.linkOverride,
            note: exc.note
          })
        )
      );

      type ReconcileFinding = {
        id: string;
        kind:
          | 'completed_master_active_series'
          | 'stale_master_anchor'
          | 'duplicate_completions'
          | 'overdue_pileup';
        taskId: string;
        title: string;
        severity: 'high' | 'medium' | 'low';
        summary: string;
        proposedAction: string;
        safeToAutoApply: boolean;
      };

      const findings: ReconcileFinding[] = [];

      for (const task of recurringTasks) {
        const isMasterDone = getTaskCompletionState(task);
        const ended = isSeriesEndedBy(task.recurringEndDate, now);

        if (isMasterDone && !ended) {
          findings.push({
            id: `completed_master_active_series:${task.id}`,
            kind: 'completed_master_active_series',
            taskId: task.id,
            title: task.title,
            severity: 'high',
            summary: `Master is in "${task.columnName}" column but series has no past recurringEndDate.`,
            proposedAction: `Set recurringEndDate to ${todayJst} (end of day JST).`,
            safeToAutoApply: true
          });
        }

        if (task.dueDate && !ended) {
          const ageDays = Math.floor(
            (todayStartJst.getTime() - new Date(task.dueDate).getTime()) / (24 * 60 * 60 * 1000)
          );
          if (ageDays > staleDays) {
            findings.push({
              id: `stale_master_anchor:${task.id}`,
              kind: 'stale_master_anchor',
              taskId: task.id,
              title: task.title,
              severity: 'low',
              summary: `Recurring master anchor dueDate is ${ageDays}d old (${task.dueDate.toISOString().slice(0, 10)}).`,
              proposedAction:
                'No change required for expansion; keep non-recurring overdue filter active.',
              safeToAutoApply: false
            });
          }
        }

        if (!ended) {
          const uncappedOverdue = resolveRecurringInstances({
            tasks: [
              {
                ...task,
                description: task.description ?? undefined,
                dueDate: task.dueDate ? task.dueDate.toISOString() : undefined,
                priority: task.priority ?? undefined,
                labels: task.labels ?? undefined,
                recurringPattern: task.recurringPattern ?? undefined,
                recurringEndDate: task.recurringEndDate
                  ? task.recurringEndDate.toISOString()
                  : undefined,
                parentTaskId: task.parentTaskId ?? undefined,
                space: task.space ?? undefined,
                boardId: task.boardId ?? undefined,
                boardName: task.boardName ?? undefined,
                columnName: task.columnName ?? undefined,
                createdAt: task.createdAt.toISOString(),
                updatedAt: task.updatedAt.toISOString(),
                type: 'task'
              }
            ],
            windowStart: lookbackStart,
            windowEnd: todayStartJst,
            completionMap,
            exceptionsMap,
            mode: 'overdue',
            referenceNow: todayStartJst
          });

          if (uncappedOverdue.length > maxOverduePerTask) {
            findings.push({
              id: `overdue_pileup:${task.id}`,
              kind: 'overdue_pileup',
              taskId: task.id,
              title: task.title,
              severity: 'medium',
              summary: `${uncappedOverdue.length} uncompleted instances in last 30d (cap=${maxOverduePerTask}).`,
              proposedAction:
                'Review missed dates: skip obsolete instances or set recurringEndDate if ended.',
              safeToAutoApply: false
            });
          }
        }
      }

      const dupTasks = new Set<string>();
      for (const [key, count] of completionCounts.entries()) {
        if (count > 1) {
          const [taskId, completedDate] = key.split('|');
          if (!dupTasks.has(taskId)) {
            dupTasks.add(taskId);
            const taskTitle = allTasks.find((item) => item.id === taskId)?.title ?? taskId;
            findings.push({
              id: `duplicate_completions:${taskId}`,
              kind: 'duplicate_completions',
              taskId,
              title: taskTitle,
              severity: 'medium',
              summary: `Duplicate completion rows detected (e.g. ${completedDate} x${count}).`,
              proposedAction: 'Keep earliest completion row per (taskId, completedDate).',
              safeToAutoApply: true
            });
          }
        }
      }

      const applied: string[] = [];
      if (mode === 'apply' && Array.isArray(body.findingIds) && body.findingIds.length > 0) {
        const requested = new Set(body.findingIds);
        const approved = findings.filter(
          (finding) => requested.has(finding.id) && finding.safeToAutoApply
        );
        const applyTasks = approved.map(async (finding) => {
          if (finding.kind === 'completed_master_active_series') {
            await db
              .update(tasks)
              .set({
                recurringEndDate: normalizeRecurringEndDate(todayJst),
                updatedAt: new Date()
              })
              .where(and(eq(tasks.id, finding.taskId), eq(tasks.userId, user.id)));
            applied.push(finding.id);
          } else if (finding.kind === 'duplicate_completions') {
            const rows = completions
              .filter((row) => row.taskId === finding.taskId)
              .toSorted((a, b) => a.completedAt.getTime() - b.completedAt.getTime());
            const seenDates = new Set<string>();
            const deleteIds: string[] = [];
            for (const row of rows) {
              if (seenDates.has(row.completedDate)) {
                deleteIds.push(row.id);
              } else {
                seenDates.add(row.completedDate);
              }
            }
            if (deleteIds.length > 0) {
              await Promise.all(
                deleteIds.map((id) => db.delete(taskCompletions).where(eq(taskCompletions.id, id)))
              );
            }
            applied.push(finding.id);
          }
        });
        await Promise.all(applyTasks);
      }

      return {
        mode,
        checkedTasks: allTasks.length,
        recurringTasks: recurringTasks.length,
        exceptionsCount: exceptions.length,
        findingCount: findings.length,
        findings,
        applied
      };
    },
    {
      body: t.Object({
        mode: t.Optional(t.Union([t.Literal('dry_run'), t.Literal('apply')])),
        space: t.Optional(t.String()),
        staleDays: t.Optional(t.Number()),
        maxOverduePerTask: t.Optional(t.Number()),
        findingIds: t.Optional(t.Array(t.String()))
      })
    }
  );
