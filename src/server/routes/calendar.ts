import { Elysia, t } from 'elysia';
import { db as database } from '../db';
import { withAuth } from '../auth/withAuth';
import { loadExternalEvents, loadTaskEvents, sortByDueDate } from '../services/agenda-events';
import { buildCalendarFeed } from '../services/calendar-feed';
import { rescheduleItems } from '../services/reschedule';
import { createCalendarFeedToken, isCalendarFeedToken } from '../utils/calendar-feed-token';
import { errorResponse } from '../utils/errors';

export const publicCalendarRoutes = new Elysia({ prefix: '/api/calendar' })
  .decorate('db', database)
  .get(
    '/ical/:userId/:token',
    async ({ params, db, set }) => {
      if (!isCalendarFeedToken(params.userId, params.token)) {
        set.status = 401;
        return 'Unauthorized';
      }

      set.headers = {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'attachment; filename="hamflow.ics"'
      };
      return buildCalendarFeed(db, params.userId);
    },
    {
      params: t.Object({
        userId: t.String(),
        token: t.String()
      })
    }
  );

export const calendarRoutes = new Elysia({ prefix: '/calendar' })
  .decorate('db', database)
  .use(withAuth())
  .get('/feed-url', ({ user, request, set }) => {
    const token = createCalendarFeedToken(user.id);
    if (!token) {
      set.status = 503;
      return errorResponse('The calendar feed is not configured on this server');
    }

    const baseUrl = process.env.BASE_URL || new URL(request.url).origin;

    return {
      url: `${baseUrl}/api/calendar/ical/${user.id}/${token}`,
      instructions:
        'Add this URL to your calendar app (Google Calendar, Apple Calendar, Outlook, etc.) as a subscription'
    };
  })
  .get(
    '/events',
    async ({ query, db, user }) => {
      const range = {
        userId: user.id,
        start: new Date(parseInt(query.start) * 1000),
        end: new Date(parseInt(query.end) * 1000),
        space: query.space ?? 'all',
        includeOverdue: query.includeOverdue === 'true',
        includeNoDueDate: query.includeNoDueDate === 'true',
        includeUpcoming: query.includeUpcoming === 'true'
      } as const;

      const [taskEvents, externalEvents] = await Promise.all([
        loadTaskEvents(db, range),
        loadExternalEvents(db, range)
      ]);
      return sortByDueDate([...taskEvents, ...externalEvents]);
    },
    {
      query: t.Object({
        start: t.String(),
        end: t.String(),
        space: t.Optional(t.Union([t.Literal('all'), t.Literal('work'), t.Literal('personal')])),
        includeOverdue: t.Optional(t.String()),
        includeNoDueDate: t.Optional(t.String()),
        includeUpcoming: t.Optional(t.String())
      })
    }
  )
  .post(
    '/reschedule',
    async ({ body, db, user, set }) => {
      if (body.items.some((item) => Number.isNaN(Date.parse(item.dueDate)))) {
        set.status = 400;
        return { error: 'dueDate must be a date' };
      }
      const { items, mergeMissed = false, joinTargetDay } = body;
      const moved = await rescheduleItems(db, user.id, items, mergeMissed, joinTargetDay);
      return { success: true, moved };
    },
    {
      body: t.Object({
        items: t.Array(
          t.Object({
            taskId: t.String({ format: 'uuid' }),
            instanceDate: t.Optional(t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
            dueDate: t.String()
          }),
          { minItems: 1, maxItems: 200 }
        ),
        mergeMissed: t.Optional(t.Boolean()),
        joinTargetDay: t.Optional(t.Boolean())
      })
    }
  );
