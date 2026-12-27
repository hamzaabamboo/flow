import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Elysia } from 'elysia';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../../../drizzle/schema';
import { tasksRoutes } from '../tasks';
import { db } from '../../db';
import { verifyColumnOwnership, verifyTaskOwnership } from '../../utils/ownership';
import { wsManager } from '../../websocket';

// Helper to serialize dates to string (simulating JSON response)
const toResponse = (obj: unknown) => JSON.parse(JSON.stringify(obj));

const createMockQueryBuilder = (resolvedValue: unknown) => {
  const builder = {
    from: () => builder,
    where: () => builder,
    orderBy: () => builder,
    limit: () => builder,
    leftJoin: () => builder,
    groupBy: () => builder,
    insert: () => builder,
    values: () => builder,
    returning: () => builder,
    update: () => builder,
    set: () => builder,
    delete: () => builder,
    // oxlint-disable-next-line unicorn/no-thenable
    then: (resolve: (value: unknown) => void) => Promise.resolve(resolvedValue).then(resolve)
  };
  return builder as unknown as ReturnType<PostgresJsDatabase['select']> &
    ReturnType<PostgresJsDatabase['insert']> &
    ReturnType<PostgresJsDatabase['update']> &
    ReturnType<PostgresJsDatabase['delete']>;
};

const createMockUpdateBuilder = (resolvedValue: unknown) => {
  const builder = {
    set: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    returning: vi.fn().mockResolvedValue(resolvedValue),
    // oxlint-disable-next-line unicorn/no-thenable
    then: (resolve: (value: unknown) => void) => Promise.resolve(resolvedValue).then(resolve)
  };
  return builder as unknown as ReturnType<PostgresJsDatabase['update']>;
};

const createMockDeleteBuilder = (resolvedValue: unknown) => {
  const builder = {
    where: vi.fn().mockReturnThis(),
    returning: vi.fn().mockResolvedValue(resolvedValue),
    // oxlint-disable-next-line unicorn/no-thenable
    then: (resolve: (value: unknown) => void) => Promise.resolve(resolvedValue).then(resolve)
  };
  return builder as unknown as ReturnType<PostgresJsDatabase['delete']>;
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
        user: { id: 'user-1', email: 'test@test.com' }
      }))
  };
});

// Mock WebSocket manager
vi.mock('../../websocket', () => ({
  wsManager: {
    broadcastToUser: vi.fn()
  }
}));

// Mock ReminderSyncService
const { syncReminders } = vi.hoisted(() => ({ syncReminders: vi.fn() }));
vi.mock('../../services/reminder-sync', () => ({
  ReminderSyncService: class {
    syncReminders = syncReminders;
  }
}));

vi.mock('../../utils/ownership', () => ({
  verifyColumnOwnership: vi.fn().mockResolvedValue(true),
  verifyTaskOwnership: vi.fn().mockResolvedValue(true)
}));

describe('Task Routes', () => {
  let app: { handle: (request: Request) => Promise<Response> };

  const patchTask = (id: string, body: unknown) =>
    app.handle(
      new Request(`http://localhost/tasks/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
    );
  const mockUser = { id: 'user-1', email: 'test@test.com' };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(db.select).mockReset();
    vi.mocked(db.insert).mockReset();
    vi.mocked(db.update).mockReset();
    vi.mocked(db.delete).mockReset();

    // Setup chainable mocks on the imported db object
    vi.mocked(db.insert).mockReturnValue(createMockQueryBuilder([]));
    vi.mocked(db.update).mockImplementation(() => createMockUpdateBuilder([]));
    vi.mocked(db.delete).mockImplementation(() => createMockDeleteBuilder([]));

    vi.mocked(db.transaction).mockImplementation((run) =>
      run(db as unknown as Parameters<typeof run>[0])
    );

    // Default select
    vi.mocked(db.select).mockReturnValue(createMockQueryBuilder([]));

    app = new Elysia()
      .decorate('db', db as unknown as PostgresJsDatabase<typeof schema>)
      .derive(() => ({ user: mockUser }))
      .use(tasksRoutes);
  });

  it('should refuse a parent task of another user', async () => {
    vi.mocked(verifyTaskOwnership).mockResolvedValueOnce(false);

    const response = await app.handle(
      new Request('http://localhost/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Child', columnId: 'col-1', parentTaskId: 'theirs' })
      })
    );

    expect(response.status).toBe(404);
    expect(verifyTaskOwnership).toHaveBeenCalledWith(expect.anything(), 'theirs', 'user-1');
    expect(db.insert).not.toHaveBeenCalled();
  });

  describe('GET /tasks', () => {
    it('should fetch tasks for a column', async () => {
      const mockRows = [
        {
          task: {
            id: 'task-1',
            title: 'Task 1',
            columnId: 'col-1',
            metadata: {},
            completed: false
          },
          columnName: 'To Do'
        },
        {
          task: {
            id: 'task-2',
            title: 'Task 2',
            columnId: 'col-1',
            metadata: {},
            completed: true
          },
          columnName: 'Completed'
        }
      ];

      vi.mocked(db.select).mockReturnValue(createMockQueryBuilder(mockRows));

      const response = await app.handle(new Request('http://localhost/tasks/column/col-1'));
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data).toEqual(
        toResponse([
          {
            id: 'task-1',
            title: 'Task 1',
            columnId: 'col-1',
            metadata: {},
            columnName: 'To Do',
            link: undefined,
            completed: false,
            completionState: 'active',
            subtasks: []
          },
          {
            id: 'task-2',
            title: 'Task 2',
            columnId: 'col-1',
            metadata: {},
            columnName: 'Completed',
            link: undefined,
            completed: true,
            completionState: 'completed',
            subtasks: []
          }
        ])
      );
    });

    it('should return each task with its own subtasks', async () => {
      const subtask = { id: 's1', taskId: 'task-2', title: 'Pack', completed: false, order: 0 };
      vi.mocked(db.select)
        .mockReturnValueOnce(createMockQueryBuilder([{ id: 'task-1' }, { id: 'task-2' }]))
        .mockReturnValueOnce(createMockQueryBuilder([subtask]));

      const response = await app.handle(new Request('http://localhost/tasks?boardId=board-1'));
      const data = await response.json();

      expect(data.map((task: { subtasks: unknown[] }) => task.subtasks)).toEqual([[], [subtask]]);
    });

    it('should apply search, priority, label filters', async () => {
      const url = 'http://localhost/tasks?search=test&priority=high&label=urgent';
      const res = await app.handle(new Request(url));
      expect(res.status).toBe(200);
      expect(db.select).toHaveBeenCalled();
    });

    it('should sort tasks correctly', async () => {
      const sorts = ['priority', 'dueDate', 'createdAt', 'updatedAt'];
      const requests = sorts.map((sortBy) => {
        const url = `http://localhost/tasks?sortBy=${sortBy}&sortOrder=asc`;
        return app.handle(new Request(url));
      });
      await Promise.all(requests);
    });

    it('should filter tasks by semantic completion state', async () => {
      const mockTasks = [
        {
          id: 'task-1',
          title: 'Task 1',
          columnId: 'col-1',
          columnName: 'Done',
          metadata: {},
          completed: true
        },
        {
          id: 'task-2',
          title: 'Task 2',
          columnId: 'col-1',
          columnName: 'Completed',
          metadata: {},
          completed: true
        },
        {
          id: 'task-3',
          title: 'Task 3',
          columnId: 'col-1',
          columnName: 'To Do',
          metadata: {},
          completed: false
        }
      ];

      vi.mocked(db.select).mockReturnValue(createMockQueryBuilder(mockTasks));

      const response = await app.handle(new Request('http://localhost/tasks?completed=true'));
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data).toEqual(
        toResponse([
          {
            id: 'task-1',
            title: 'Task 1',
            columnId: 'col-1',
            columnName: 'Done',
            metadata: {},
            link: undefined,
            completed: true,
            completionState: 'completed',
            subtasks: []
          },
          {
            id: 'task-2',
            title: 'Task 2',
            columnId: 'col-1',
            columnName: 'Completed',
            metadata: {},
            link: undefined,
            completed: true,
            completionState: 'completed',
            subtasks: []
          }
        ])
      );
    });
  });

  describe('POST /tasks', () => {
    it('should create a new task', async () => {
      const newTask = {
        columnId: 'col-1',
        title: 'New Task',
        description: 'Task description'
      };

      const createdTask = {
        id: 'task-new',
        ...newTask,
        userId: mockUser.id,
        completed: false,
        createdAt: new Date().toISOString()
      };

      const mockChain = {
        values: vi.fn().mockReturnThis(),
        onConflictDoNothing: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([createdTask])
      };
      vi.mocked(db.insert).mockReturnValue(
        mockChain as unknown as ReturnType<PostgresJsDatabase['insert']>
      );

      const response = await app.handle(
        new Request('http://localhost/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newTask)
        })
      );

      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data).toEqual(toResponse(createdTask));
      expect(wsManager.broadcastToUser).toHaveBeenCalledWith(mockUser.id, {
        type: 'task-update',
        data: { taskId: 'task-new', columnId: 'col-1', action: 'created' }
      });
    });

    it('should put a task without a column on the first open column of the space', async () => {
      const mockInsertChain = {
        values: vi.fn().mockReturnThis(),
        onConflictDoNothing: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([{ id: 't1', columnId: 'todo' }])
      };
      vi.mocked(db.select)
        .mockReturnValueOnce(
          createMockQueryBuilder([{ id: 'b1', columnOrder: ['done', 'doing', 'todo'] }])
        )
        .mockReturnValueOnce(
          createMockQueryBuilder([
            { id: 'done', name: 'Done' },
            { id: 'todo', name: 'To Do' },
            { id: 'doing', name: 'Doing' }
          ])
        );
      vi.mocked(db.insert).mockReturnValue(
        mockInsertChain as unknown as ReturnType<PostgresJsDatabase['insert']>
      );

      await app.handle(
        new Request('http://localhost/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Buy milk', space: 'personal' })
        })
      );

      expect(mockInsertChain.values).toHaveBeenCalledWith(
        expect.objectContaining({ columnId: 'todo' })
      );
    });

    it('should save subtasks and labels in creation', async () => {
      const apiMock = db;
      vi.mocked(apiMock.select).mockReturnValue(createMockQueryBuilder([{ id: 'col-1' }]));
      const mockInsertChain = {
        values: vi.fn().mockReturnThis(),
        onConflictDoNothing: vi.fn().mockReturnThis(),
        returning: vi
          .fn()
          .mockResolvedValue([{ id: 't1', title: 'T', columnId: 'col-1', labels: ['L1'] }])
      };
      vi.mocked(apiMock.insert).mockReturnValue(
        mockInsertChain as unknown as ReturnType<PostgresJsDatabase['insert']>
      );

      const response = await app.handle(
        new Request('http://localhost/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: 'New Task',
            columnId: 'col-1',
            labels: ['L1'],
            subtasks: [{ title: 'Sub 1' }]
          })
        })
      );

      expect(response.status).toBe(200);
      expect(mockInsertChain.values).toHaveBeenCalledWith([
        { taskId: 't1', title: 'Sub 1', completed: false, order: 0 }
      ]);
    });

    describe('with an ID made by the client', () => {
      const id = '3f0b6f0e-52a4-4b57-9d0c-6f1f6f6c2a11';
      const createAgain = (saved: unknown[]) => {
        vi.mocked(db.insert).mockReturnValue({
          values: vi.fn().mockReturnThis(),
          onConflictDoNothing: vi.fn().mockReturnThis(),
          returning: vi.fn().mockResolvedValue([])
        } as unknown as ReturnType<PostgresJsDatabase['insert']>);
        vi.mocked(db.select).mockReturnValue(createMockQueryBuilder(saved));
        return app.handle(
          new Request('http://localhost/tasks', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id,
              title: 'Once',
              columnId: 'col-1',
              subtasks: [{ title: 'A' }]
            })
          })
        );
      };

      it('should return the saved task when the request is repeated', async () => {
        const response = await createAgain([{ id, title: 'Once', columnId: 'col-1' }]);

        expect(response.status).toBe(200);
        expect((await response.json()).id).toBe(id);
        expect(db.insert).toHaveBeenCalledTimes(1);
        expect(syncReminders).not.toHaveBeenCalled();
        expect(wsManager.broadcastToUser).not.toHaveBeenCalled();
      });

      it('should not reveal a task of another user', async () => {
        const response = await createAgain([]);

        expect(response.ok).toBe(false);
        expect(await response.text()).not.toContain('Once');
      });
    });
  });

  describe('DELETE /tasks/:id', () => {
    it('should mark the column as changed so the board keeps its last activity', async () => {
      const task = { id: 'task-1', columnId: 'col-1' };
      const updates: { table: unknown; set: ReturnType<typeof vi.fn> }[] = [];
      vi.mocked(db.select).mockReturnValue(createMockQueryBuilder([task]));
      vi.mocked(db.delete).mockReturnValue(createMockDeleteBuilder([task]));
      vi.mocked(db.update).mockImplementation((table) => {
        const builder = createMockUpdateBuilder([]);
        updates.push({ table, set: builder.set as unknown as ReturnType<typeof vi.fn> });
        return builder;
      });

      const response = await app.handle(
        new Request('http://localhost/tasks/task-1', { method: 'DELETE' })
      );

      expect(response.status).toBe(200);
      const column = updates.find(({ table }) => table === schema.columns);
      expect(column?.set).toHaveBeenCalledWith({ updatedAt: expect.any(Date) });
      expect(updates.some(({ table }) => table === schema.boards)).toBe(false);
    });
  });

  describe('PATCH /tasks/:id', () => {
    it('should update a task', async () => {
      const updates = { title: 'Updated Task', completed: true };
      const updatedTask = {
        id: 'task-1',
        ...updates,
        columnId: 'col-1',
        updatedAt: new Date().toISOString()
      };

      vi.mocked(db.select).mockReturnValueOnce(createMockQueryBuilder([updatedTask]));
      vi.mocked(db.update).mockReturnValue(createMockUpdateBuilder([updatedTask]));

      const response = await app.handle(
        new Request('http://localhost/tasks/task-1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updates)
        })
      );

      const data = await response.json();
      expect(response.status).toBe(200);
      expect(data).toEqual(toResponse(updatedTask));
    });

    it('should complete a non-recurring task by moving columns', async () => {
      const mockTask = { id: 't1', columnId: 'c1', title: 'T', recurringPattern: null };
      const currentColumn = { id: 'c1', boardId: 'b1', name: 'To Do' };
      const boardColumns = [
        { id: 'c1', name: 'To Do' },
        { id: 'c2', name: 'Completed' }
      ];
      const updatedTask = { ...mockTask, columnId: 'c2' };
      const mockUpdateBuilder = createMockUpdateBuilder([updatedTask]);
      const setSpy = (mockUpdateBuilder as unknown as { set: ReturnType<typeof vi.fn> }).set;

      vi.mocked(db.select)
        .mockReturnValueOnce(createMockQueryBuilder([mockTask]))
        .mockReturnValueOnce(createMockQueryBuilder([currentColumn]))
        .mockReturnValueOnce(createMockQueryBuilder(boardColumns));
      vi.mocked(db.update).mockReturnValue(mockUpdateBuilder);

      const response = await app.handle(
        new Request('http://localhost/tasks/t1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            completed: true
          })
        })
      );

      expect(response.status).toBe(200);
      expect(setSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          columnId: 'c2'
        })
      );
    });

    it('should clear the due date, link, recurrence and reminder', async () => {
      const mockTask = {
        id: 't1',
        columnId: 'c1',
        metadata: { link: 'https://a.example', tags: [] }
      };
      const mockUpdateBuilder = createMockUpdateBuilder([mockTask]);
      vi.mocked(db.select).mockReturnValue(createMockQueryBuilder([mockTask]));
      vi.mocked(db.update).mockReturnValue(mockUpdateBuilder);

      const response = await patchTask('t1', {
        dueDate: null,
        link: null,
        recurringPattern: null,
        recurringEndDate: null,
        reminderMinutesBefore: null
      });

      expect(response.status).toBe(200);
      expect(vi.mocked(mockUpdateBuilder.set).mock.calls[0][0]).toMatchObject({
        dueDate: null,
        metadata: { link: undefined, tags: [] },
        recurringPattern: null,
        recurringEndDate: null,
        reminderMinutesBefore: null
      });
    });

    it("should not touch another user's task", async () => {
      vi.mocked(db.select).mockReturnValue(createMockQueryBuilder([]));

      const response = await patchTask('t1', { title: 'Mine now' });

      expect(response.status).toBe(404);
      expect(db.update).not.toHaveBeenCalled();
    });

    it('should keep an open task in its column when it is saved as not completed', async () => {
      const mockTask = { id: 't1', columnId: 'c1', recurringPattern: null };
      const mockUpdateBuilder = createMockUpdateBuilder([mockTask]);
      vi.mocked(db.select)
        .mockReturnValueOnce(createMockQueryBuilder([mockTask]))
        .mockReturnValueOnce(
          createMockQueryBuilder([{ id: 'c1', boardId: 'b1', name: 'Backlog' }])
        );
      vi.mocked(db.update).mockReturnValue(mockUpdateBuilder);

      await patchTask('t1', { title: 'Renamed', completed: false });

      const saved = vi.mocked(mockUpdateBuilder.set).mock.calls[0][0];
      expect(saved).toMatchObject({ title: 'Renamed', columnId: undefined });
    });

    it('should handle subtasks update', async () => {
      const mockTask = { id: 't1', columnId: 'c1', title: 'T' };

      vi.mocked(db.select).mockReturnValue(createMockQueryBuilder([mockTask]));
      vi.mocked(db.update).mockReturnValue(createMockUpdateBuilder([mockTask]));
      vi.mocked(db.delete).mockReturnValue(createMockDeleteBuilder([]));
      vi.mocked(db.insert).mockReturnValue(createMockQueryBuilder([]));

      const response = await app.handle(
        new Request('http://localhost/tasks/t1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subtasks: [{ title: 'Sub 1', completed: false }]
          })
        })
      );

      expect(response.status).toBe(200);
      expect(db.delete).toHaveBeenCalled(); // subtasks delete
      expect(db.insert).toHaveBeenCalled(); // subtasks insert
    });

    it('should leave subtasks alone when an edit does not send them', async () => {
      const mockTask = { id: 't1', columnId: 'c1', title: 'T' };

      vi.mocked(db.select).mockReturnValue(createMockQueryBuilder([mockTask]));
      vi.mocked(db.update).mockReturnValue(createMockUpdateBuilder([mockTask]));

      await app.handle(
        new Request('http://localhost/tasks/t1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Renamed' })
        })
      );

      expect(db.delete).not.toHaveBeenCalled();
    });

    it('should handle recurring task completion (create log)', async () => {
      const mockTask = { id: 't1', columnId: 'c1', title: 'T', recurringPattern: 'daily' };
      const mockUpdateBuilder = createMockUpdateBuilder([mockTask]);
      const setSpy = (mockUpdateBuilder as unknown as { set: ReturnType<typeof vi.fn> }).set;

      // 1. Get task
      vi.mocked(db.select).mockReturnValueOnce(createMockQueryBuilder([mockTask]));
      // 2. Existing completion check
      vi.mocked(db.select).mockReturnValueOnce(createMockQueryBuilder([]));

      vi.mocked(db.insert).mockReturnValue(createMockQueryBuilder([]));
      vi.mocked(db.update).mockReturnValue(mockUpdateBuilder);

      const response = await app.handle(
        new Request('http://localhost/tasks/t1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            completed: true,
            instanceDate: '2024-01-01'
          })
        })
      );

      expect(response.status).toBe(200);
      expect(db.insert).toHaveBeenCalled(); // taskCompletions insert
      expect(setSpy).toHaveBeenCalled();
      const updatePayload = setSpy.mock.calls[0][0] as Record<string, unknown>;
      expect(updatePayload.columnId).toBeUndefined();
    });
  });

  describe('POST /tasks/:id/completion', () => {
    it('should complete recurring task instance without moving parent column', async () => {
      const mockTask = { id: 't1', columnId: 'c1', title: 'T', recurringPattern: 'daily' };

      vi.mocked(db.select).mockReturnValueOnce(createMockQueryBuilder([mockTask]));
      vi.mocked(db.select).mockReturnValueOnce(createMockQueryBuilder([]));
      vi.mocked(db.insert).mockReturnValue(createMockQueryBuilder([]));

      const response = await app.handle(
        new Request('http://localhost/tasks/t1/completion', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            completed: true,
            instanceDate: '2024-01-01'
          })
        })
      );

      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.recurring).toBe(true);
      expect(data.instanceDate).toBe('2024-01-01');
      expect(db.insert).toHaveBeenCalled();
      expect(vi.mocked(db.update).mock.calls).toEqual([[schema.tasks]]);
    });

    it('should complete non-recurring task by moving it to semantic done column', async () => {
      const currentTask = { id: 't1', columnId: 'c1', title: 'T', recurringPattern: null };
      const currentColumn = { id: 'c1', boardId: 'b1', name: 'To Do' };
      const boardColumns = [
        { id: 'c1', name: 'To Do' },
        { id: 'c2', name: 'Completed' }
      ];
      const updatedTask = { ...currentTask, columnId: 'c2' };

      vi.mocked(db.select)
        .mockReturnValueOnce(createMockQueryBuilder([currentTask]))
        .mockReturnValueOnce(createMockQueryBuilder([currentColumn]))
        .mockReturnValueOnce(createMockQueryBuilder(boardColumns));
      vi.mocked(db.update).mockReturnValue(createMockUpdateBuilder([updatedTask]));

      const response = await app.handle(
        new Request('http://localhost/tasks/t1/completion', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            completed: true
          })
        })
      );

      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.recurring).toBe(false);
      expect(data.task.columnId).toBe('c2');
      expect(db.update).toHaveBeenCalled();
    });
  });

  describe('GET /tasks with limit', () => {
    const rows = [1, 2, 3].map((count) => ({
      id: `6f1c1f5e-0d6b-4a52-9f0e-2f5c5b1f7a1${count}`,
      title: `Task ${count}`,
      metadata: {},
      columnName: count === 2 ? 'Done' : 'To Do',
      updatedAt: new Date(`2026-12-24T00:00:0${count}Z`)
    }));

    const list = async (query: string) => {
      vi.mocked(db.select)
        .mockReturnValueOnce(createMockQueryBuilder(rows))
        .mockReturnValueOnce(createMockQueryBuilder([]));
      const response = await app.handle(new Request(`http://localhost/tasks${query}`));
      return { status: response.status, body: await response.json().catch(() => null) };
    };

    it('should stay a plain list without limit', async () => {
      const { body } = await list('?updatedSince=2026-12-24T00:00:00Z');

      expect(body.map(({ title }: { title: string }) => title)).toEqual([
        'Task 1',
        'Task 2',
        'Task 3'
      ]);
    });

    it('should return a page and a cursor while more tasks follow', async () => {
      const { body } = await list('?limit=2');

      expect(body.tasks).toHaveLength(2);
      expect(Buffer.from(body.nextCursor, 'base64url').toString()).toBe(
        `2026-12-24T00:00:02.000Z|${rows[1].id}`
      );
      expect((await list('?limit=3')).body.nextCursor).toBeNull();
    });

    it('should keep the cursor when the completed filter shortens the page', async () => {
      const { body } = await list('?limit=2&completed=false');

      expect(body.tasks).toHaveLength(1);
      expect(body.nextCursor).not.toBeNull();
    });

    it.each(['?limit=0', '?limit=201', '?limit=1.5', '?limit=many'])(
      'should refuse %s',
      async (query) => {
        expect((await list(query)).status).toBe(422);
      }
    );
  });

  describe('POST /tasks/bulk-complete', () => {
    const ownId = '6f1c1f5e-0d6b-4a52-9f0e-2f5c5b1f7a10';
    const foreignId = '7a2d2a6f-1e7c-4b63-8a1f-3a6d6c2a8b21';

    it('should bulk complete tasks', async () => {
      const taskIds = [ownId, ownId];
      const mockTask = { id: ownId, columnId: 'col-1', userId: mockUser.id };
      const mockColumn = { id: 'col-1', boardId: 'board-1', name: 'To Do' };
      const doneColumn = { id: 'col-done', boardId: 'board-1', name: 'Done' };

      vi.mocked(db.select)
        .mockReturnValueOnce(createMockQueryBuilder([mockTask]))
        .mockReturnValueOnce(createMockQueryBuilder([mockColumn]))
        .mockReturnValueOnce(createMockQueryBuilder([doneColumn]));

      vi.mocked(db.update).mockReturnValue(createMockUpdateBuilder([{ id: 'task-updated' }]));

      const response = await app.handle(
        new Request('http://localhost/tasks/bulk-complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ taskIds, completed: true })
        })
      );

      const data = await response.json();
      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.updated).toHaveLength(1);
      expect(data.failed).toEqual([]);
      expect(syncReminders).toHaveBeenCalledWith(
        expect.objectContaining({ taskId: 'task-updated' })
      );
    });

    it('should say why a task was not completed', async () => {
      const mockTask = { id: ownId, columnId: 'col-1', userId: mockUser.id };
      const mockColumn = { id: 'col-1', boardId: 'board-1', name: 'Ideas' };

      vi.mocked(db.select)
        .mockReturnValueOnce(createMockQueryBuilder([mockTask]))
        .mockReturnValueOnce(createMockQueryBuilder([mockColumn]))
        .mockReturnValueOnce(createMockQueryBuilder([mockColumn]));

      const response = await app.handle(
        new Request('http://localhost/tasks/bulk-complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ taskIds: [ownId, foreignId, 'not-an-id'] })
        })
      );

      const { updated, failed } = await response.json();
      expect(updated).toEqual([]);
      expect(failed).toEqual([
        { id: foreignId, error: 'Task not found' },
        { id: 'not-an-id', error: 'Task not found' },
        { id: ownId, error: expect.stringContaining('Done') }
      ]);
      expect(db.update).not.toHaveBeenCalled();
    });
  });

  describe('POST /tasks/reorder', () => {
    const reorder = (body: unknown) =>
      app.handle(
        new Request('http://localhost/tasks/reorder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        })
      );

    it('should store the order without touching tasks already in the column', async () => {
      const columnUpdate = createMockUpdateBuilder([]);
      vi.mocked(db.update).mockReturnValueOnce(columnUpdate);

      const response = await reorder({ columnId: 'col-1', taskIds: ['task-2', 'task-1'] });

      expect(response.status).toBe(200);
      expect(columnUpdate.set).toHaveBeenCalledWith(
        expect.objectContaining({ taskOrder: ['task-2', 'task-1'] })
      );
      expect(vi.mocked(db.update).mock.calls).toEqual([[schema.columns]]);
    });

    it('should move a card that comes from another column', async () => {
      const arriving = { id: 'task-1', columnId: 'col-0' };
      const taskUpdate = createMockUpdateBuilder([{ ...arriving, columnId: 'col-1' }]);
      vi.mocked(db.select).mockReturnValueOnce(createMockQueryBuilder([arriving]));
      vi.mocked(db.update)
        .mockReturnValueOnce(createMockUpdateBuilder([]))
        .mockReturnValueOnce(taskUpdate);

      await reorder({ columnId: 'col-1', taskIds: ['task-2', 'task-1'] });

      expect(taskUpdate.set).toHaveBeenCalledWith(expect.objectContaining({ columnId: 'col-1' }));
      expect(syncReminders).toHaveBeenCalledTimes(1);
    });

    it('should complete the latest open date of a series dropped on Done and keep its column', async () => {
      vi.useFakeTimers({ now: new Date('2026-12-23T03:00:00Z'), toFake: ['Date'] });
      const series = {
        id: 'task-1',
        userId: 'user-1',
        columnId: 'col-0',
        title: 'Water plants',
        dueDate: new Date('2026-12-07T01:00:00Z'),
        createdAt: new Date('2026-12-01T01:00:00Z'),
        recurringPattern: 'weekly'
      };
      const columnUpdate = createMockUpdateBuilder([]);
      const completion = createMockQueryBuilder([]);
      const values = vi.spyOn(completion as unknown as { values: () => unknown }, 'values');
      vi.mocked(db.select)
        .mockReturnValueOnce(createMockQueryBuilder([series]))
        .mockReturnValueOnce(createMockQueryBuilder([{ name: 'Done' }]))
        .mockReturnValue(createMockQueryBuilder([]));
      vi.mocked(db.insert).mockReturnValue(completion);
      vi.mocked(db.update)
        .mockReturnValueOnce(createMockUpdateBuilder([]))
        .mockReturnValueOnce(columnUpdate);

      const response = await reorder({ columnId: 'done', taskIds: ['task-2', 'task-1'] });
      vi.useRealTimers();

      expect(await response.json()).toEqual({
        success: true,
        taskOrder: ['task-2'],
        completedDates: [{ title: 'Water plants', instanceDate: '2026-12-21' }]
      });
      expect(values).toHaveBeenCalledWith(
        expect.objectContaining({ taskId: 'task-1', completedDate: '2026-12-21' })
      );
      expect(vi.mocked(db.update).mock.calls).toEqual([[schema.tasks], [schema.columns]]);
      expect(syncReminders).toHaveBeenCalledTimes(1);
    });

    it("should reject another user's column", async () => {
      vi.mocked(verifyColumnOwnership).mockResolvedValueOnce(false);

      const response = await reorder({ columnId: 'bad', taskIds: [] });

      expect(response.status).toBe(404);
      expect(db.update).not.toHaveBeenCalled();
    });
  });

  describe('POST /tasks/:id/split', () => {
    const series = {
      id: 't1',
      columnId: 'c1',
      title: 'Water plants',
      dueDate: new Date('2026-12-01T01:00:00Z'),
      recurringPattern: 'weekly',
      recurringEndDate: new Date('2027-03-31T14:59:59Z')
    };

    const split = (effectiveDate: string) =>
      app.handle(
        new Request('http://localhost/tasks/t1/split', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ effectiveDate, newPattern: 'biweekly' })
        })
      );

    it('should start a new series that keeps the end date and the subtasks', async () => {
      const taskInsert = {
        values: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([{ ...series, id: 't2' }])
      };
      const subtaskInsert = { values: vi.fn().mockResolvedValue([]) };
      vi.mocked(db.select)
        .mockReturnValueOnce(createMockQueryBuilder([series]))
        .mockReturnValueOnce(
          createMockQueryBuilder([{ id: 's1', title: 'Fill can', order: 0, completed: true }])
        );
      const seriesUpdate = createMockUpdateBuilder([series]);
      vi.mocked(db.update).mockReturnValueOnce(seriesUpdate);
      vi.mocked(db.insert)
        .mockReturnValueOnce(taskInsert as unknown as ReturnType<PostgresJsDatabase['insert']>)
        .mockReturnValueOnce(subtaskInsert as unknown as ReturnType<PostgresJsDatabase['insert']>);

      await split('2026-12-22');

      expect(seriesUpdate.set).toHaveBeenCalledWith(
        expect.objectContaining({ recurringEndDate: new Date('2026-12-21T14:59:59Z') })
      );
      expect(taskInsert.values).toHaveBeenCalledWith(
        expect.objectContaining({
          dueDate: new Date('2026-12-22T01:00:00Z'),
          recurringPattern: 'biweekly',
          recurringEndDate: series.recurringEndDate
        })
      );
      expect(subtaskInsert.values).toHaveBeenCalledWith([
        { taskId: 't2', title: 'Fill can', order: 0 }
      ]);
    });

    it('should change the series itself when it is split at its first date', async () => {
      vi.mocked(db.select).mockReturnValueOnce(createMockQueryBuilder([series]));
      const seriesUpdate = createMockUpdateBuilder([series]);
      vi.mocked(db.update).mockReturnValueOnce(seriesUpdate);

      const response = await split('2026-12-01');

      expect((await response.json()).newTask.id).toBe('t1');
      expect(seriesUpdate.set).toHaveBeenCalledWith(
        expect.objectContaining({ recurringPattern: 'biweekly' })
      );
      expect(db.insert).not.toHaveBeenCalled();
    });
  });
});
