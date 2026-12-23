import { Elysia, t } from 'elysia';
import { eq, and } from 'drizzle-orm';
import { db as database } from '../db';
import { tasks, columns, boards, inboxItems } from '../../../drizzle/schema';
import { withAuth } from '../auth/withAuth';
import { getTaskCompletionState } from '../utils/taskCompletion';
import { loadTaskEvents } from '../services/agenda-events';
import { loadCompletionsByDay } from '../services/completion-stats';
import { countOpenHabits } from '../services/habit-queries';
import { isDeclined } from '../../shared/utils/ownerAnswer';
import { getJstDayEnd, getJstDayStart, toJstDateKey } from '../../shared/utils/timezone';

export const statsRoutes = new Elysia({ prefix: '/stats' })
  .decorate('db', database)
  .use(withAuth())

  .get('/test', () => ({ test: 'working' }))

  .get(
    '/badges',
    async ({ query, db, user }) => {
      const { space = 'all' } = query;
      const today = toJstDateKey(new Date());

      // Fetch inbox count (only unprocessed items)
      const inboxWhere =
        space === 'all'
          ? and(eq(inboxItems.userId, user.id), eq(inboxItems.processed, false))
          : and(
              eq(inboxItems.userId, user.id),
              eq(inboxItems.space, space as 'work' | 'personal'),
              eq(inboxItems.processed, false)
            );
      const inbox = await db.select().from(inboxItems).where(inboxWhere);
      const inboxCount = inbox.length;

      // Fetch tasks with columns
      const tasksWhere =
        space === 'all'
          ? eq(tasks.userId, user.id)
          : and(eq(tasks.userId, user.id), eq(boards.space, space as 'work' | 'personal'));

      const userTasks = await db
        .select({
          task: tasks,
          columnName: columns.name
        })
        .from(tasks)
        .leftJoin(columns, eq(tasks.columnId, columns.id))
        .leftJoin(boards, eq(columns.boardId, boards.id))
        .where(tasksWhere);

      const tasksWithColumns = userTasks.map((taskWithColumn) => ({
        ...taskWithColumn.task,
        columnName: taskWithColumn.columnName ?? null
      }));

      const openTasks = tasksWithColumns.filter((task) => !getTaskCompletionState(task));
      const agendaEvents = await loadTaskEvents(db, {
        userId: user.id,
        space,
        start: getJstDayStart(today),
        end: getJstDayEnd(today),
        includeOverdue: true
      });
      const dueEvents = agendaEvents.filter((event) => !event.completed && !isDeclined(event));
      const openHabits = await countOpenHabits(db, user.id, space, today);

      return {
        inbox: inboxCount,
        agenda: dueEvents.length + openHabits,
        tasks: openTasks.length
      };
    },
    {
      query: t.Object({
        space: t.Optional(t.Union([t.Literal('all'), t.Literal('work'), t.Literal('personal')]))
      })
    }
  )

  // Get task completion analytics by date range
  .get(
    '/analytics/completions',
    async ({ query, db, user }) => {
      const { startDate, endDate, space = 'all' } = query;

      const completions = await loadCompletionsByDay(db, {
        userId: user.id,
        space,
        startDate,
        endDate
      });

      return {
        startDate,
        endDate,
        space,
        completions
      };
    },
    {
      query: t.Object({
        startDate: t.String(),
        endDate: t.String(),
        space: t.Optional(t.Union([t.Literal('all'), t.Literal('work'), t.Literal('personal')]))
      })
    }
  );
