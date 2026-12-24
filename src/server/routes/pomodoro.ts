import { Elysia, t } from 'elysia';
import { eq, and, gte, isNull, or } from 'drizzle-orm';
import { withAuth } from '../auth/withAuth';
import { pomodoroSessions, pomodoroActiveState } from '../../../drizzle/schema';
import { getJstDayStart, toJstDateKey } from '../../shared/utils/timezone';
import { wsManager } from '../websocket';
import { errorResponse } from '../utils/errors';
import { verifyTaskOwnership } from '../utils/ownership';

export const pomodoroRoutes = new Elysia({ prefix: '/pomodoro' })
  .use(withAuth())
  // Get completed sessions for today
  .get('/', async ({ db, user }) => {
    const today = getJstDayStart(toJstDateKey(new Date()));

    return db
      .select()
      .from(pomodoroSessions)
      .where(
        and(
          eq(pomodoroSessions.userId, user.id),
          or(
            gte(pomodoroSessions.completedAt, today),
            and(isNull(pomodoroSessions.completedAt), gte(pomodoroSessions.startTime, today))
          )
        )
      );
  })
  // Save completed session
  .post(
    '/',
    async ({ body, db, user, set }) => {
      if (body.taskId && !(await verifyTaskOwnership(db, body.taskId, user.id))) {
        set.status = 404;
        return errorResponse('Task not found');
      }

      const startTime = new Date(body.startTime);
      const findSession = () =>
        db
          .select()
          .from(pomodoroSessions)
          .where(
            and(eq(pomodoroSessions.userId, user.id), eq(pomodoroSessions.startTime, startTime))
          )
          .limit(1);
      const [existing] = await findSession();
      if (existing) return existing;

      const endTime = new Date(startTime.getTime() + body.duration * 60 * 1000);
      const [session] = await db
        .insert(pomodoroSessions)
        .values({
          ...body,
          userId: user.id,
          type: 'focus',
          startTime,
          endTime,
          completedAt: endTime
        })
        .onConflictDoNothing()
        .returning();
      return session ?? (await findSession())[0];
    },
    {
      body: t.Object({
        taskId: t.Optional(t.String()),
        duration: t.Number(),
        startTime: t.String()
      })
    }
  )
  // Get active timer state
  .get('/active', async ({ db, user }) => {
    const [state] = await db
      .select()
      .from(pomodoroActiveState)
      .where(eq(pomodoroActiveState.userId, user.id));

    return state ?? null;
  })
  // Update active timer state
  .post(
    '/active',
    async ({ body, db, user, set }) => {
      if (body.taskId && !(await verifyTaskOwnership(db, body.taskId, user.id))) {
        set.status = 404;
        return errorResponse('Task not found');
      }

      const dbData = {
        userId: user.id,
        type: body.type,
        duration: body.duration,
        timeLeft: body.timeLeft,
        isRunning: body.isRunning,
        startTime: body.isRunning ? new Date() : null,
        completedSessions: body.completedSessions,
        taskId: body.taskId || null,
        taskTitle: body.taskTitle || null,
        updatedAt: new Date()
      };

      // Upsert (insert or update)
      const [state] = await db
        .insert(pomodoroActiveState)
        .values(dbData)
        .onConflictDoUpdate({
          target: pomodoroActiveState.userId,
          set: dbData
        })
        .returning();

      // Broadcast to user's connected clients
      if (body.isRunning) {
        wsManager.broadcastToUser(user.id, {
          type: 'pomodoro-state',
          data: { event: 'started', state }
        });
      } else {
        wsManager.broadcastToUser(user.id, {
          type: 'pomodoro-state',
          data: { event: 'paused', state }
        });
      }

      return { success: true, state };
    },
    {
      body: t.Object({
        type: t.Union([t.Literal('work'), t.Literal('short-break'), t.Literal('long-break')]),
        duration: t.Number(),
        timeLeft: t.Number(),
        isRunning: t.Boolean(),
        completedSessions: t.Number(),
        taskId: t.Optional(t.String()),
        taskTitle: t.Optional(t.String())
      })
    }
  )
  // Clear active timer (when completed or reset)
  .delete('/active', async ({ db, user }) => {
    await db.delete(pomodoroActiveState).where(eq(pomodoroActiveState.userId, user.id));

    wsManager.broadcastToUser(user.id, {
      type: 'pomodoro-state',
      data: { event: 'cleared', state: null }
    });

    return { success: true };
  });
