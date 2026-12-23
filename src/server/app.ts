import { join } from 'path';
import { Elysia } from 'elysia';
import { cors } from '@elysiajs/cors';
import { staticPlugin } from '@elysiajs/static';
import { cookie as cookiePlugin } from '@elysiajs/cookie';
import { wrap } from '@bogeychan/elysia-logger';
import { renderPage } from 'vike/server';
import { connect } from 'elysia-connect-middleware';
import { sql } from 'drizzle-orm';

import { db } from './db';
import { handleRequestError } from './error-handler';
import { logger } from './logger';
import { webhookRoutes } from './routes/webhook';
import { calendarRoutes, publicCalendarRoutes } from './routes/calendar';
import { boardRoutes } from './routes/boards';
import { columnsRoutes } from './routes/columns';
import { tasksRoutes } from './routes/tasks';
import { subtasksRoutes } from './routes/subtasks';
import { inboxRoutes } from './routes/inbox';
import { pomodoroRoutes } from './routes/pomodoro';
import { habitsRoutes } from './routes/habits';
import { commandRoutes } from './routes/command';
import { chatRoutes } from './routes/chat';
import { chatRoutes } from './routes/chat';
import { searchRoutes } from './routes/search';
import { settingsRoutes } from './routes/settings';
import { autoOrganizeRoutes } from './routes/autoOrganize';
import { remindersRoutes } from './routes/reminders';
import { statsRoutes } from './routes/stats';
import { apiTokensRoutes } from './routes/api-tokens';
import { externalCalendarsRoutes } from './routes/external-calendars';
import { notesRoutes } from './routes/notes';
import { oidcAuth } from './auth/oidc';
import { readSessionUser, sessionCookie, sessionJwt } from './auth/session';
import { socketRoutes } from './auth/socket';
import { cronJobs } from './cron';
import { users } from 'drizzle/schema';

const _app = new Elysia({
  serve: {
    port: 3000,
    idleTimeout: 60
  }
})
  // Add logger middleware
  .use(wrap(logger, { autoLogging: false }));

const isProduction = process.env.NODE_ENV === 'production';
const root = join(process.cwd());

// Vike SSR setup
if (!isProduction) {
  const { createDevMiddleware } = await import('vike/server');
  const { devMiddleware } = await createDevMiddleware({ root });
  _app.use(connect(devMiddleware));
} else {
  // In production, serve static assets
  _app.use(
    staticPlugin({
      assets: join(root, 'dist', 'client'),
      prefix: '/'
    })
  );
}

const app = _app
  .onError(handleRequestError)
  .get('/healthz', async () => {
    await db.execute(sql`select 1`);
    return { status: 'ok', revision: process.env.APP_REVISION || 'unknown' };
  })
  .use(
    cors({
      origin: process.env.FRONTEND_URL || 'http://localhost:3001',
      credentials: true
    })
  )
  .use(cookiePlugin())
  .use(sessionJwt())
  .state('db', db)
  // OAuth/OIDC auth routes (public)
  .use(oidcAuth)
  // Public webhook endpoints
  .use(webhookRoutes)
  // Public calendar iCal feed
  .use(publicCalendarRoutes)
  // Cron jobs
  .use(cronJobs)
  // Protected API Routes
  .group('/api', (api) =>
    api
      .use(boardRoutes)
      .use(columnsRoutes)
      .use(tasksRoutes)
      .use(subtasksRoutes)
      .use(inboxRoutes)
      .use(pomodoroRoutes)
      .use(habitsRoutes)
      .use(commandRoutes)
      .use(chatRoutes)
      .use(chatRoutes)
      .use(searchRoutes)
      .use(settingsRoutes)
      .use(calendarRoutes)
      .use(remindersRoutes)
      .use(statsRoutes)
      .use(apiTokensRoutes)
      .use(externalCalendarsRoutes)
      .use(autoOrganizeRoutes)
      .use(notesRoutes)
  )
  // WebSocket for real-time updates
  .use(socketRoutes)
  // Catch-all route for SSR (must be last)
  .get('/*', async ({ request, cookie, jwt }) => {
    let user = await readSessionUser(cookie.auth.value, jwt, db);

    // Auto-login in development if no session
    if (!user && !isProduction) {
      const [firstUser] = await db.select().from(users).limit(1);

      if (firstUser) {
        user = { id: firstUser.id, email: firstUser.email, name: firstUser.name };
        cookie.auth.set(
          sessionCookie(await jwt.sign({ userId: user.id, email: user.email, name: user.name }))
        );
        logger.info(`Auto-logged in as: ${firstUser.email}`);
      }
    }

    const pageContextInit = {
      urlOriginal: request.url,
      user,
      headersOriginal: Object.fromEntries(request.headers.entries())
    };
    const pageContext = await renderPage(pageContextInit);
    const { httpResponse } = pageContext;

    if (!httpResponse) {
      return new Response('Not Found', { status: 404 });
    }

    const { body, statusCode, headers } = httpResponse;
    return new Response(body, {
      status: statusCode,
      headers: headers as HeadersInit
    });
  });

export { app, _app };
export type App = typeof app;
