import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Elysia } from 'elysia';
import {
  PgSelectBuilder,
  PgInsertBuilder,
  PgUpdateBuilder,
  PgTransaction
} from 'drizzle-orm/pg-core';
import { PostgresJsDatabase, PostgresJsQueryResultHKT } from 'drizzle-orm/postgres-js';
import { ExtractTablesWithRelations } from 'drizzle-orm';
import * as schema from '../../../../drizzle/schema';
import { inboxRoutes } from '../inbox';
import { db } from '../../db';
import { wsManager } from '../../websocket';

// Define Mock DB Chain Helper
const createMockQueryBuilder = (resolvedValue: unknown) => {
  const builder = {
    from: () => builder,
    where: () => builder,
    orderBy: () => builder,
    limit: () => builder,
    leftJoin: () => builder,
    innerJoin: () => builder,
    groupBy: () => builder,
    insert: () => builder,
    values: () => builder,
    onConflictDoNothing: () => builder,
    returning: () => builder,
    update: () => builder,
    set: () => builder,
    delete: () => builder,
    // oxlint-disable-next-line unicorn/no-thenable
    then: (resolve: (value: unknown) => void) => Promise.resolve(resolvedValue).then(resolve)
  };
  return builder as unknown as PgSelectBuilder<any, any> &
    PgInsertBuilder<any, any, any> &
    PgUpdateBuilder<any, any>;
};

// Mock the DB module
vi.mock('../../db', () => ({
  db: {
    select: vi.fn(),
    from: vi.fn(),
    where: vi.fn(),
    insert: vi.fn(),
    values: vi.fn(),
    returning: vi.fn(),
    update: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
    limit: vi.fn(),
    leftJoin: vi.fn(),
    groupBy: vi.fn(),
    orderBy: vi.fn(),
    transaction: vi.fn()
  }
}));

// Mock withAuth
vi.mock('../../auth/withAuth', async () => {
  const { Elysia: MockElysia } = await import('elysia');
  return {
    withAuth: () =>
      new MockElysia().derive({ as: 'global' }, () => ({
        user: { id: 'user-123', email: 'test@example.com' }
      }))
  };
});

// Mock WebSocket
vi.mock('../../websocket', () => ({
  wsManager: {
    broadcastToUser: vi.fn()
  }
}));

const mockSyncReminders = vi.hoisted(() => vi.fn());
vi.mock('../../services/reminder-sync', () => ({
  ReminderSyncService: class {
    syncReminders = mockSyncReminders;
  }
}));

type DBTransaction = PgTransaction<
  PostgresJsQueryResultHKT,
  typeof schema,
  ExtractTablesWithRelations<typeof schema>
>;

describe('Inbox Routes', () => {
  let app: { handle: (request: Request) => Promise<Response> };
  const mockUser = { id: 'user-123', email: 'test@example.com' };

  beforeEach(() => {
    vi.resetAllMocks();
    mockSyncReminders.mockResolvedValue(undefined);

    // Setup chainable mocks on the imported db object
    vi.mocked(db.insert).mockReturnThis();
    vi.mocked(db.update).mockReturnThis();
    vi.mocked(db.delete).mockReturnThis();

    // Transaction mock
    vi.mocked(db.transaction).mockImplementation(((cb: (tx: DBTransaction) => unknown) =>
      cb(db as unknown as DBTransaction)) as unknown as typeof db.transaction);

    // Default select
    vi.mocked(db.select).mockReturnValue(createMockQueryBuilder([]));

    app = new Elysia()
      .decorate('db', db as unknown as PostgresJsDatabase<typeof schema>)
      .derive(() => ({ user: mockUser }))
      .use(inboxRoutes);
  });

  describe('GET /inbox', () => {
    it('should fetch inbox items', async () => {
      const mockItems = [{ id: 'i1', title: 'Inbox 1', userId: mockUser.id, space: 'work' }];

      vi.mocked(db.select).mockReturnValue(createMockQueryBuilder(mockItems));

      const response = await app.handle(new Request('http://localhost/inbox?space=work'));

      const data = await response.json();
      expect(response.status).toBe(200);
      expect(data).toHaveLength(1);
      expect(data[0].title).toBe('Inbox 1');
    });
  });

  describe('captured details', () => {
    const storedDetails = {
      description: 'With hotfix',
      priority: 'high',
      deadline: '2026-12-28T15:00:00+09:00',
      labels: ['deploy'],
      link: 'https://example.com'
    };

    it('should list stored details as fields instead of raw JSON', async () => {
      vi.mocked(db.select).mockReturnValue(
        createMockQueryBuilder([
          { id: 'i1', title: 'Deploy', description: JSON.stringify(storedDetails), space: 'work' }
        ])
      );

      const response = await app.handle(new Request('http://localhost/inbox?space=work'));
      const [item] = await response.json();

      expect(item).toMatchObject({ title: 'Deploy', ...storedDetails });
    });

    it('should keep the details when an item becomes a task', async () => {
      const values = vi.fn().mockReturnThis();
      const item = {
        id: 'i1',
        title: 'Deploy',
        description: JSON.stringify(storedDetails),
        space: 'work'
      };
      const task = { id: 't1', columnId: 'c1', title: 'Deploy', userId: mockUser.id };
      vi.mocked(db.select).mockReturnValue(createMockQueryBuilder([{ boardId: 'b1' }]));
      vi.mocked(db.transaction).mockImplementation(
        async (cb: (tx: DBTransaction) => Promise<unknown>) =>
          cb({
            update: () => createMockQueryBuilder([item]),
            insert: () => ({ values, returning: vi.fn().mockResolvedValue([task]) })
          } as unknown as DBTransaction)
      );

      const response = await app.handle(
        new Request('http://localhost/inbox/convert', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ itemId: 'i1', columnId: 'c1' })
        })
      );

      expect(response.status).toBe(200);
      expect(values).toHaveBeenCalledWith({
        columnId: 'c1',
        title: 'Deploy',
        userId: mockUser.id,
        description: 'With hotfix',
        priority: 'high',
        dueDate: new Date('2026-12-28T06:00:00Z'),
        labels: ['deploy'],
        metadata: { link: 'https://example.com' }
      });
      expect(mockSyncReminders).toHaveBeenCalledWith(expect.objectContaining({ taskId: 't1' }));
      expect(wsManager.broadcastToUser).toHaveBeenCalledWith(mockUser.id, {
        type: 'task-update',
        data: { taskId: 't1', columnId: 'c1', action: 'created' }
      });
    });
  });

  describe('POST /inbox', () => {
    it('should accept content longer than a title', async () => {
      const values = vi.fn().mockReturnThis();
      vi.mocked(db.insert).mockReturnValue({
        values,
        onConflictDoNothing: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([{ id: 'i3' }])
      } as unknown as ReturnType<typeof db.insert>);
      const content = `Meeting notes\n${'x'.repeat(1500)}`;

      const response = await app.handle(
        new Request('http://localhost/inbox', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content, space: 'personal' })
        })
      );

      expect(response.status).toBe(200);
      expect(values).toHaveBeenCalledWith({
        userId: mockUser.id,
        space: 'personal',
        title: 'Meeting notes',
        description: content
      });
    });

    it('should return the saved item when a request with the same ID is repeated', async () => {
      const id = '3f0b6f0e-52a4-4b57-9d0c-6f1f6f6c2a11';
      vi.mocked(db.insert).mockReturnValue(createMockQueryBuilder([]));
      vi.mocked(db.select).mockReturnValue(createMockQueryBuilder([{ id, title: 'Once' }]));

      const response = await app.handle(
        new Request('http://localhost/inbox', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, content: 'Once', space: 'work' })
        })
      );

      expect(response.status).toBe(200);
      expect((await response.json()).data.id).toBe(id);
      expect(wsManager.broadcastToUser).not.toHaveBeenCalled();
    });

    it('should create an inbox item', async () => {
      const newItem = { content: 'New Item', space: 'work' };
      const createdItem = { id: 'i2', title: 'New Item', space: 'work' };

      vi.mocked(db.insert).mockReturnValue(createMockQueryBuilder([createdItem]));

      const response = await app.handle(
        new Request('http://localhost/inbox', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newItem)
        })
      );

      const data = await response.json();
      expect(response.status).toBe(200);
      expect(data.data.title).toBe('New Item');
    });
  });

  describe('POST /inbox/convert', () => {
    const convert = (body: { itemId: string; columnId: string }) =>
      app.handle(
        new Request('http://localhost/inbox/convert', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        })
      );

    const mockTransaction = (item: unknown) => {
      const insert = vi.fn(() => createMockQueryBuilder([{ id: 't1', title: 'Inbox 1' }]));
      vi.mocked(db.transaction).mockImplementation(
        async (cb: (tx: DBTransaction) => Promise<unknown>) =>
          cb({
            update: () => createMockQueryBuilder(item ? [item] : []),
            insert
          } as unknown as DBTransaction)
      );
      return insert;
    };

    it('should convert item to task', async () => {
      vi.mocked(db.select).mockReturnValue(createMockQueryBuilder([{ boardId: 'b1' }]));
      mockTransaction({ id: 'i1', title: 'Inbox 1', description: null, space: 'work' });

      const response = await convert({ itemId: 'i1', columnId: 'c1' });

      const data = await response.json();
      expect(response.status).toBe(200);
      expect(data.data.id).toBe('t1');
    });

    it('should return 404 for a missing or already converted item', async () => {
      vi.mocked(db.select).mockReturnValue(createMockQueryBuilder([{ boardId: 'b1' }]));
      const insert = mockTransaction(null);

      const response = await convert({ itemId: 'bad', columnId: 'c1' });

      expect(response.status).toBe(404);
      expect(insert).not.toHaveBeenCalled();
    });

    it("should refuse a column on someone else's board", async () => {
      const response = await convert({ itemId: 'i1', columnId: 'foreign' });

      expect(response.status).toBe(404);
      expect(db.transaction).not.toHaveBeenCalled();
    });
  });

  describe('POST /inbox/delete', () => {
    it('should handle multiple items deletion', async () => {
      const mockItems = [
        { id: 'i1', space: 'work' },
        { id: 'i2', space: 'personal' }
      ];
      vi.mocked(db.select).mockReturnValueOnce(createMockQueryBuilder(mockItems));
      vi.mocked(db.delete).mockReturnValue(createMockQueryBuilder([]));

      const res = await app.handle(
        new Request('http://localhost/inbox/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ itemIds: ['i1', 'i2'] })
        })
      );

      expect(res.status).toBe(200);
      expect(db.delete).toHaveBeenCalled();
    });
  });
});
