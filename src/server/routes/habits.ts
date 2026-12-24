import { Elysia, t } from 'elysia';
import { eq, and } from 'drizzle-orm';
import { withAuth } from '../auth/withAuth';
import type { Database } from '../db';
import { habits, habitLogs } from '../../../drizzle/schema';
import { shiftDateKey, toJstDateKey } from '../../shared/utils/timezone';
import { fetchCompletedDates, listHabits, type HabitRow } from '../services/habit-queries';
import { replaceHabitReminders, setHabitReminderSilenced } from '../services/habit-reminder-state';
import { notFound } from '../utils/errors';
import {
  calculateHabitStats,
  calculateStreak,
  dateKeyToLogDate,
  isHabitDue
} from '../utils/habit-stats';

const NO_DATES: Set<string> = new Set();

async function findHabit(db: Database, habitId: string, userId: string): Promise<HabitRow> {
  const [habit] = await db
    .select()
    .from(habits)
    .where(and(eq(habits.id, habitId), eq(habits.userId, userId)));

  if (!habit) throw notFound('Habit not found');
  return habit;
}

export const habitsRoutes = new Elysia({ prefix: '/habits' })
  .use(withAuth())
  .get('/', async ({ query, db, user }) => {
    const today = toJstDateKey(new Date());
    const dateKey = query.date || today;
    const isWeekView = query.view === 'week' && !!query.date;
    const userHabits = await listHabits(db, {
      userId: user.id,
      space: query.space || 'work',
      activeOnly: !!query.date
    });

    const completedDates = await fetchCompletedDates(
      db,
      userHabits.map((habit) => habit.id),
      isWeekView ? shiftDateKey(dateKey, 6) : dateKey
    );

    const describeHabit = (habit: HabitRow, day: string) => {
      const completed = completedDates.get(habit.id) ?? NO_DATES;
      return {
        ...habit,
        link: habit.metadata?.link,
        completedToday: completed.has(day),
        currentStreak: calculateStreak(habit, completed, day < today ? day : today)
      };
    };

    if (isWeekView) {
      return Array.from({ length: 7 }, (_, index) => shiftDateKey(dateKey, index)).flatMap((day) =>
        userHabits
          .filter((habit) => isHabitDue(habit, day))
          .map((habit) => ({ ...describeHabit(habit, day), checkDate: day }))
      );
    }

    if (query.date) {
      return userHabits
        .filter((habit) => isHabitDue(habit, dateKey))
        .map((habit) => describeHabit(habit, dateKey));
    }

    return userHabits.map((habit) => ({
      ...describeHabit(habit, today),
      ...calculateHabitStats(habit, completedDates.get(habit.id) ?? NO_DATES, today)
    }));
  })
  .post(
    '/',
    async ({ body, db, user }) => {
      const metadata = body.link ? { link: body.link } : {};

      const [newHabit] = await db
        .insert(habits)
        .values({
          name: body.name,
          description: body.description,
          space: body.space || 'work',
          userId: user.id,
          frequency: body.frequency as 'daily' | 'weekly',
          targetDays: body.targetDays || [],
          reminderTime: body.reminderTime || null,
          color: body.color || '#3b82f6',
          metadata
        })
        .returning();

      await replaceHabitReminders(db, { after: newHabit });

      return {
        ...newHabit,
        link: newHabit.metadata?.link
      };
    },
    {
      body: t.Object({
        name: t.String(),
        description: t.Optional(t.String()),
        frequency: t.String(),
        space: t.Optional(t.String()),
        targetDays: t.Optional(t.Array(t.Number())),
        reminderTime: t.Optional(t.String()),
        color: t.Optional(t.String()),
        link: t.Optional(t.String())
      })
    }
  )
  .patch(
    '/:id',
    async ({ params, body, db, user }) => {
      const currentHabit = await findHabit(db, params.id, user.id);

      const updateData: Record<string, unknown> = {
        updatedAt: new Date()
      };

      if (body.name !== undefined) updateData.name = body.name;
      if (body.description !== undefined) updateData.description = body.description;
      if (body.frequency !== undefined) updateData.frequency = body.frequency as 'daily' | 'weekly';
      if (body.targetDays !== undefined) updateData.targetDays = body.targetDays;
      if (body.reminderTime !== undefined) updateData.reminderTime = body.reminderTime;
      if (body.color !== undefined) updateData.color = body.color;
      if (body.active !== undefined) updateData.active = body.active;
      if (body.link !== undefined) {
        updateData.metadata = { ...currentHabit.metadata, link: body.link };
      }

      const [updated] = await db
        .update(habits)
        .set(updateData)
        .where(eq(habits.id, currentHabit.id))
        .returning();

      await replaceHabitReminders(db, { before: currentHabit, after: updated });

      return {
        ...updated,
        link: updated.metadata?.link
      };
    },
    {
      params: t.Object({ id: t.String() }),
      body: t.Object({
        name: t.Optional(t.String()),
        description: t.Optional(t.String()),
        frequency: t.Optional(t.String()),
        targetDays: t.Optional(t.Array(t.Number())),
        reminderTime: t.Optional(t.String()),
        color: t.Optional(t.String()),
        active: t.Optional(t.Boolean()),
        link: t.Optional(t.String())
      })
    }
  )
  .delete('/:id', async ({ params, db, user }) => {
    const habit = await findHabit(db, params.id, user.id);
    const customFields = { ...habit.metadata?.customFields, deletedAt: new Date().toISOString() };

    await db
      .update(habits)
      .set({
        active: false,
        metadata: { ...habit.metadata, customFields },
        updatedAt: new Date()
      })
      .where(eq(habits.id, habit.id));
    await replaceHabitReminders(db, { before: habit });

    return { success: true };
  })
  .post(
    '/:id/log',
    async ({ params, body, db, user }) => {
      const habit = await findHabit(db, params.id, user.id);
      const logDate = dateKeyToLogDate(body.date);
      const completedAt = new Date();

      const [updated] = await db
        .update(habitLogs)
        .set({ completed: body.completed, completedAt })
        .where(and(eq(habitLogs.habitId, habit.id), eq(habitLogs.date, logDate)))
        .returning();

      const [saved] =
        updated || !body.completed
          ? [updated]
          : await db
              .insert(habitLogs)
              .values({ habitId: habit.id, date: logDate, completedAt, completed: true })
              .onConflictDoNothing()
              .returning();

      await setHabitReminderSilenced(db, habit, body.date, body.completed);

      return saved ?? { success: true };
    },
    {
      params: t.Object({ id: t.String() }),
      body: t.Object({
        date: t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' }),
        completed: t.Boolean()
      })
    }
  )
  .get('/:id/stats', async ({ params, db, user }) => {
    const habit = await findHabit(db, params.id, user.id);
    const today = toJstDateKey(new Date());
    const completed = (await fetchCompletedDates(db, [habit.id], today)).get(habit.id) ?? NO_DATES;

    return {
      habitId: habit.id,
      currentStreak: calculateStreak(habit, completed, today),
      ...calculateHabitStats(habit, completed, today)
    };
  });
