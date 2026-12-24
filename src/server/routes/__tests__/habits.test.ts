import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from 'vitest';
import { Elysia } from 'elysia';
import { PgSelectBuilder, PgInsertBuilder, PgUpdateBuilder } from 'drizzle-orm/pg-core';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../../../drizzle/schema';
import { habits, reminders } from '../../../../drizzle/schema';

type Habit = typeof habits.$inferSelect;
interface CalendarHabit extends Habit {
  link?: string | null;
  completedToday: boolean;
  currentStreak: number;
  checkDate?: string;
}

// --- MOCKS ---

const createMockQueryBuilder = (resolvedValue: unknown) => {
  const builder = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    leftJoin: vi.fn().mockReturnThis(),
    groupBy: vi.fn().mockReturnThis(),
    returning: vi.fn().mockResolvedValue(resolvedValue), // For insert/update returning
    values: vi.fn().mockReturnThis(),
    onConflictDoNothing: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnThis(),
    // oxlint-disable-next-line unicorn/no-thenable
    then: (resolve: (value: unknown) => void) => Promise.resolve(resolvedValue).then(resolve)
  };
  return builder as unknown as PgSelectBuilder<any, any> &
    PgInsertBuilder<any, any, any> &
    PgUpdateBuilder<any, any>;
};

vi.mock('../../db', () => ({
  db: {
    select: vi.fn(),
    from: vi.fn(),
    where: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    values: vi.fn(),
    set: vi.fn(),
    returning: vi.fn()
  }
}));

vi.mock('../../auth/withAuth', () => ({
  withAuth: () => (app: Elysia) =>
    app
      .decorate('user', { id: 'user-1', email: 'test@example.com' })
      .derive(() => ({ user: { id: 'user-1', email: 'test@example.com' } }))
}));

import { habitsRoutes } from '../habits';
import { db } from '../../db';

const logRequest = (body: { date: string; completed: boolean }) =>
  new Request('http://localhost/habits/h1/log', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

describe('Habit Routes', () => {
  let app: { handle: (request: Request) => Promise<Response> };

  beforeEach(() => {
    vi.resetAllMocks();
    console.log('BeforeEach: Mocks reset');
    // Default mocks
    vi.mocked(db.select).mockReturnValue(createMockQueryBuilder([]));
    vi.mocked(db.insert).mockReturnValue(createMockQueryBuilder([]));
    vi.mocked(db.update).mockReturnValue(createMockQueryBuilder([]));
    vi.mocked(db.delete).mockReturnValue(
      createMockQueryBuilder([]) as unknown as ReturnType<typeof db.delete>
    );

    app = new Elysia()
      .decorate('db', db as unknown as PostgresJsDatabase<typeof schema>)
      .use(habitsRoutes);
    console.log('BeforeEach: App initialized');
  });

  describe('GET /habits', () => {
    it('should list user habits', async () => {
      const mockHabits = [
        {
          id: 'h1',
          name: 'Exercise',
          active: true,
          userId: 'user-1',
          frequency: 'daily',
          createdAt: new Date()
        }
      ];
      vi.mocked(db.select).mockReturnValue(createMockQueryBuilder(mockHabits));

      const response = await app.handle(new Request('http://localhost/habits'));

      const data = await response.json();
      expect(response.status).toBe(200);
      expect(data).toHaveLength(1);
      expect(data[0]).toMatchObject({ name: 'Exercise', currentStreak: 0, totalCompletions: 0 });
    });

    it('should filter habits by date (active=true)', async () => {
      vi.mocked(db.select).mockReturnValue(createMockQueryBuilder([]));

      await app.handle(new Request('http://localhost/habits?date=2024-01-01'));

      expect(db.select).toHaveBeenCalled();
    });

    it('should support week view', async () => {
      const mockHabits = [
        { id: 'h1', name: 'Daily', frequency: 'daily', active: true, userId: 'user-1' },
        {
          id: 'h2',
          name: 'Weekly Monday',
          frequency: 'weekly',
          targetDays: [1],
          active: true,
          userId: 'user-1'
        } // 1 = Monday
      ];

      // Mock fetch habits
      vi.mocked(db.select).mockReturnValueOnce(createMockQueryBuilder(mockHabits));
      vi.mocked(db.select).mockReturnValueOnce(createMockQueryBuilder([]));

      // query date 2024-01-01 is a Monday
      const response = await app.handle(
        new Request('http://localhost/habits?view=week&date=2024-01-01')
      );

      const data = await response.json();
      expect(response.status).toBe(200);
      // Should return flattened list of occurrences for the week
      expect(Array.isArray(data)).toBe(true);

      // Verify Monday (2024-01-01) has both habits
      const mondayItems = data.filter((d: CalendarHabit) => d.checkDate === '2024-01-01');
      expect(mondayItems).toHaveLength(2); // Daily + Monday Weekly

      // Verify Tuesday (2024-01-02) has only daily
      const tuesdayItems = data.filter((d: CalendarHabit) => d.checkDate === '2024-01-02');
      expect(tuesdayItems).toHaveLength(1); // Daily only
    });

    it('should filter habits correctly in day view', async () => {
      const mockHabits = [
        { id: 'h1', name: 'Daily', frequency: 'daily', active: true },
        { id: 'h2', name: 'Weekly Monday', frequency: 'weekly', targetDays: [1], active: true }
      ];

      vi.mocked(db.select).mockReturnValueOnce(createMockQueryBuilder(mockHabits)); // Habits
      vi.mocked(db.select).mockReturnValueOnce(createMockQueryBuilder([]));

      const resMonday = await app.handle(
        new Request('http://localhost/habits?view=day&date=2024-01-01') // Monday
      );
      const dataMonday = await resMonday.json();
      expect(dataMonday).toHaveLength(2);

      // 2. Test Tuesday (No Match for h2)
      vi.mocked(db.select).mockReturnValueOnce(createMockQueryBuilder(mockHabits)); // Habits
      vi.mocked(db.select).mockReturnValueOnce(createMockQueryBuilder([]));

      const resTuesday = await app.handle(
        new Request('http://localhost/habits?view=day&date=2024-01-02') // Tuesday
      );
      const dataTuesday = await resTuesday.json();
      expect(dataTuesday).toHaveLength(1);
      expect(dataTuesday[0].id).toBe('h1');
    });
  });

  describe('POST /habits', () => {
    it('should create a new habit', async () => {
      const newHabitIn = {
        name: 'Read',
        frequency: 'daily',
        space: 'personal'
      };
      const newHabitOut = { ...newHabitIn, id: 'h2', userId: 'user-1' };

      vi.mocked(db.insert).mockReturnValue(createMockQueryBuilder([newHabitOut]));

      const response = await app.handle(
        new Request('http://localhost/habits', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newHabitIn)
        })
      );

      const data = await response.json();
      expect(response.status).toBe(200);
      expect(data.id).toBe('h2');
    });
  });

  describe('PATCH /habits/:id', () => {
    it('should update habit fields', async () => {
      const updatePayload = { name: 'Read Book' };

      // Mock getting current habit
      vi.mocked(db.select).mockReturnValueOnce(
        createMockQueryBuilder([{ id: 'h1', userId: 'user-1', active: true }])
      );
      // Mock update return
      vi.mocked(db.update).mockReturnValueOnce(
        createMockQueryBuilder([{ id: 'h1', name: 'Read Book' }])
      );

      const response = await app.handle(
        new Request('http://localhost/habits/h1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updatePayload)
        })
      );

      const data = await response.json();
      expect(response.status).toBe(200);
      expect(data.name).toBe('Read Book');
    });
  });

  describe('reminders after a change', () => {
    const habit = {
      id: 'h1',
      name: 'Run',
      active: true,
      userId: 'user-1',
      frequency: 'daily',
      reminderTime: '21:00'
    };

    const renameHabit = () =>
      app.handle(
        new Request('http://localhost/habits/h1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'Evening run' })
        })
      );

    beforeEach(() => {
      vi.mocked(db.select).mockReturnValueOnce(createMockQueryBuilder([habit]));
      vi.mocked(db.update).mockReturnValueOnce(
        createMockQueryBuilder([{ ...habit, name: 'Evening run' }])
      );
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("should keep today's reminder when a habit is edited in the afternoon in Japan", async () => {
      vi.useFakeTimers({ now: new Date('2026-12-24T07:00:00Z'), toFake: ['Date'] });
      const insert = createMockQueryBuilder([]);
      vi.mocked(db.insert).mockReturnValue(insert);

      await renameHabit();

      expect(db.delete).toHaveBeenCalledTimes(1);
      expect((insert as unknown as { values: Mock }).values).toHaveBeenCalledWith({
        userId: 'user-1',
        reminderTime: new Date('2026-12-24T12:00:00Z'),
        message: 'Habit reminder: Evening run'
      });
    });

    it('should not remind again about a habit already done today', async () => {
      vi.useFakeTimers({ now: new Date('2026-12-24T07:00:00Z'), toFake: ['Date'] });
      vi.mocked(db.select).mockReturnValueOnce(
        createMockQueryBuilder([{ habitId: 'h1', date: new Date('2026-12-24T00:00:00Z') }])
      );

      await renameHabit();

      expect(db.insert).not.toHaveBeenCalled();
    });
  });

  describe('DELETE /habits/:id', () => {
    it('should turn the habit off and mark it as deleted', async () => {
      const update = createMockQueryBuilder([]);
      vi.mocked(db.select).mockReturnValueOnce(
        createMockQueryBuilder([
          { id: 'h1', name: 'Run', userId: 'user-1', metadata: { link: 'https://example.com' } }
        ])
      );
      vi.mocked(db.update).mockReturnValue(update);

      const response = await app.handle(
        new Request('http://localhost/habits/h1', { method: 'DELETE' })
      );

      expect(response.status).toBe(200);
      expect((update as unknown as { set: Mock }).set).toHaveBeenCalledWith(
        expect.objectContaining({
          active: false,
          metadata: {
            link: 'https://example.com',
            customFields: { deletedAt: expect.any(String) }
          }
        })
      );
      expect(db.delete).toHaveBeenCalledTimes(1);
    });
  });

  describe('POST /habits/:id/log', () => {
    beforeEach(() => {
      vi.mocked(db.select).mockReturnValueOnce(
        createMockQueryBuilder([{ id: 'h1', name: 'Run', userId: 'user-1' }])
      );
    });

    it('should log a habit completion', async () => {
      vi.mocked(db.insert).mockReturnValueOnce(
        createMockQueryBuilder([{ id: 'l1', completed: true }])
      );

      const response = await app.handle(logRequest({ date: '2024-01-01', completed: true }));

      const data = await response.json();
      expect(response.status).toBe(200);
      expect(data.completed).toBe(true);
      expect(db.insert).toHaveBeenCalledTimes(1);
    });

    it('should accept a second tap that arrives at the same moment', async () => {
      const insert = createMockQueryBuilder([]);
      vi.mocked(db.insert).mockReturnValueOnce(insert);

      const response = await app.handle(logRequest({ date: '2024-01-01', completed: true }));

      expect(response.status).toBe(200);
      expect(
        (insert as unknown as { onConflictDoNothing: Mock }).onConflictDoNothing
      ).toHaveBeenCalled();
    });

    it('should update an existing log instead of adding another', async () => {
      vi.mocked(db.update).mockReturnValueOnce(
        createMockQueryBuilder([{ id: 'l1', completed: false }])
      );

      const response = await app.handle(logRequest({ date: '2024-01-01', completed: false }));

      const data = await response.json();
      expect(response.status).toBe(200);
      expect(data.completed).toBe(false);
      expect(db.insert).not.toHaveBeenCalled();
    });

    it('should silence the reminder of the day the habit was completed on', async () => {
      const reminderUpdate = createMockQueryBuilder([]);
      vi.mocked(db.update)
        .mockReturnValueOnce(createMockQueryBuilder([{ id: 'l1', completed: true }]))
        .mockReturnValueOnce(reminderUpdate);

      await app.handle(logRequest({ date: '2024-01-01', completed: true }));

      expect(db.update).toHaveBeenLastCalledWith(reminders);
      expect((reminderUpdate as unknown as { set: Mock }).set).toHaveBeenCalledWith({ sent: true });
    });

    it('should reject a date that is not a calendar day', async () => {
      const response = await app.handle(
        logRequest({ date: '2024-01-01T08:00:00Z', completed: true })
      );

      expect(response.status).toBe(422);
    });
  });

  describe('GET /habits/:id/stats', () => {
    it('should calculate stats and the streak from the completion log', async () => {
      vi.useFakeTimers({ now: new Date('2024-01-10T03:00:00Z'), toFake: ['Date'] });

      vi.mocked(db.select)
        .mockReturnValueOnce(
          createMockQueryBuilder([
            {
              id: 'h1',
              name: 'Run',
              frequency: 'daily',
              userId: 'user-1',
              createdAt: new Date('2024-01-01T03:00:00Z')
            }
          ])
        )
        .mockReturnValueOnce(
          createMockQueryBuilder(
            ['2024-01-07', '2024-01-08', '2024-01-09'].map((day) => ({
              habitId: 'h1',
              date: new Date(`${day}T00:00:00Z`),
              completed: true
            }))
          )
        );

      const response = await app.handle(new Request('http://localhost/habits/h1/stats'));
      const data = await response.json();
      vi.useRealTimers();

      expect(response.status).toBe(200);
      expect(data).toEqual({
        habitId: 'h1',
        currentStreak: 3,
        totalCompletions: 3,
        expectedOccurrences: 9,
        completionRate: 33
      });
    });
  });

  describe('GET /habits?view=week (Advanced)', () => {
    it('should map completions correctly to days', async () => {
      // Mock Monday Jan 1 2024
      const mondayStr = '2024-01-01';

      const mockHabit = {
        id: 'h1',
        name: 'Daily',
        frequency: 'daily',
        active: true,
        userId: 'user-1'
      };
      // Log for Monday only
      const mockLog = {
        id: 'l1',
        habitId: 'h1',
        date: new Date('2024-01-01T00:00:00.000Z'),
        completed: true
      };

      vi.mocked(db.select).mockReturnValueOnce(createMockQueryBuilder([mockHabit]));
      vi.mocked(db.select).mockReturnValueOnce(createMockQueryBuilder([mockLog])); // Logs

      const response = await app.handle(
        new Request(`http://localhost/habits?view=week&date=${mondayStr}`)
      );

      const data = await response.json();
      expect(response.status).toBe(200);

      // Monday Item (2024-01-01) -> completedToday should be TRUE
      const mondayItem = data.find((d: CalendarHabit) => d.checkDate === '2024-01-01');
      expect(mondayItem).toBeDefined();
      expect(mondayItem.completedToday).toBe(true);

      // Tuesday Item (2024-01-02) -> completedToday should be FALSE
      const tuesdayItem = data.find((d: CalendarHabit) => d.checkDate === '2024-01-02');
      expect(tuesdayItem).toBeDefined();
      expect(tuesdayItem.completedToday).toBe(false);
    });
  });
});
