import { Elysia, t } from 'elysia';
import { eq, and, or, desc, ilike, sql } from 'drizzle-orm';
import { withAuth } from '../auth/withAuth';
import { tasks, boards, columns } from '../../../drizzle/schema';

const DEFAULT_LIMIT = 20;

export const searchRoutes = new Elysia({ prefix: '/search' }).use(withAuth()).get(
  '/',
  async ({ query, db, user }) => {
    const { q, space = 'all', type = 'all' } = query;
    const limit = Number(query.limit) || DEFAULT_LIMIT;
    const searchTerm = `%${q}%`;
    const inSpace = space === 'all' ? undefined : eq(boards.space, space);

    const taskResults =
      type === 'boards'
        ? []
        : await db
            .select({
              id: tasks.id,
              title: tasks.title,
              description: tasks.description,
              boardId: boards.id,
              boardName: boards.name,
              columnName: columns.name,
              space: boards.space,
              type: sql<string>`'task'`
            })
            .from(tasks)
            .innerJoin(columns, eq(tasks.columnId, columns.id))
            .innerJoin(boards, eq(columns.boardId, boards.id))
            .where(
              and(
                eq(tasks.userId, user.id),
                inSpace,
                or(ilike(tasks.title, searchTerm), ilike(tasks.description, searchTerm))
              )
            )
            .orderBy(desc(tasks.updatedAt))
            .limit(limit);

    const boardResults =
      type === 'tasks'
        ? []
        : await db
            .select({
              id: boards.id,
              name: boards.name,
              space: boards.space,
              type: sql<string>`'board'`
            })
            .from(boards)
            .where(and(eq(boards.userId, user.id), inSpace, ilike(boards.name, searchTerm)))
            .orderBy(desc(boards.updatedAt))
            .limit(limit);

    const results = [...taskResults, ...boardResults];
    return { results, query: q, total: results.length };
  },
  {
    query: t.Object({
      q: t.String(),
      space: t.Optional(t.Union([t.Literal('all'), t.Literal('work'), t.Literal('personal')])),
      type: t.Optional(t.Union([t.Literal('all'), t.Literal('tasks'), t.Literal('boards')])),
      limit: t.Optional(t.String())
    })
  }
);
