import { afterEach, describe, it, expect, beforeEach, vi } from 'vitest';
import { Elysia } from 'elysia';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../../../drizzle/schema';
import { db } from '../../db';
import { commandRoutes } from '../command';
import { commandProcessor } from '../../../mastra/agents/commandProcessor';
import { wsManager } from '../../websocket';

const createMockQueryBuilder = (resolvedValue: unknown) => {
  const builder = {
    from: () => builder,
    where: () => builder,
    leftJoin: () => builder,
    innerJoin: () => builder,
    orderBy: () => builder,
    limit: () => builder,
    insert: () => builder,
    values: () => builder,
    returning: () => builder,
    update: () => builder,
    set: () => builder,
    delete: () => builder,
    // oxlint-disable-next-line unicorn/no-thenable
    then: (resolve: (value: unknown) => void) => Promise.resolve(resolvedValue).then(resolve)
  };

  return builder as unknown as ReturnType<PostgresJsDatabase['select']>;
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

vi.mock('../../db', () => ({
  db: {
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn()
  }
}));

vi.mock('../../auth/withAuth', async () => {
  const { Elysia: MockElysia } = await import('elysia');
  return {
    withAuth: () =>
      new MockElysia().derive({ as: 'global' }, () => ({
        user: { id: 'user-1', email: 'test@test.com' }
      }))
  };
});

vi.mock('../../websocket', () => ({ wsManager: { broadcastToUser: vi.fn() } }));
vi.mock('../../utils/board-activity', () => ({ touchBoards: vi.fn() }));

const mockSyncReminders = vi.hoisted(() => vi.fn());
vi.mock('../../services/reminder-sync', () => ({
  ReminderSyncService: class {
    syncReminders = mockSyncReminders;
  }
}));

const createInsertSpy = (row: unknown = { id: 'new-1' }) => {
  const values = vi.fn(() => ({ returning: () => Promise.resolve([row]) }));
  vi.mocked(db.insert).mockReturnValue({ values } as unknown as ReturnType<typeof db.insert>);
  return values;
};

vi.mock('../../../mastra/agents/commandProcessor', () => ({
  commandProcessor: {
    generate: vi.fn()
  }
}));

describe('Command Routes', () => {
  let app: { handle: (request: Request) => Promise<Response> };

  beforeEach(() => {
    vi.clearAllMocks();
    mockSyncReminders.mockResolvedValue(undefined);
    vi.mocked(db.select).mockReturnValue(createMockQueryBuilder([]));
    vi.mocked(db.update).mockReturnValue(createMockUpdateBuilder([]));

    app = new Elysia()
      .decorate('db', db as unknown as PostgresJsDatabase<typeof schema>)
      .derive(() => ({ user: { id: 'user-1', email: 'test@test.com' } }))
      .use(commandRoutes);
  });

  const post = (path: string, body: unknown) =>
    app.handle(
      new Request(`http://localhost/command${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
    );

  const mockIntent = (intent: Record<string, unknown>) =>
    vi.mocked(commandProcessor.generate).mockResolvedValue({
      text: JSON.stringify(intent)
    } as Awaited<ReturnType<typeof commandProcessor.generate>>);

  const promptText = () => {
    const [messages] = vi.mocked(commandProcessor.generate).mock.calls.at(-1)!;
    return (messages as Array<{ content: string }>)[0].content;
  };

  describe('on a server that runs in UTC', () => {
    const originalTimezone = process.env.TZ;

    beforeEach(() => {
      process.env.TZ = 'UTC';
      vi.useFakeTimers({ now: new Date('2026-12-24T07:30:00Z'), toFake: ['Date'] });
    });

    afterEach(() => {
      process.env.TZ = originalTimezone;
      vi.useRealTimers();
    });

    it('should tell the parser the current time in Japan', async () => {
      mockIntent({ action: 'create_task', title: 'Buy milk' });

      await post('/', { command: 'buy milk tomorrow', space: 'work' });

      expect(promptText()).toContain('Current time (JST): 2026-12-24T16:30:00+09:00');
      expect(promptText()).toContain('Day of week: Thursday');
    });

    it('should read a reminder without an offset as Japan time', async () => {
      mockIntent({
        action: 'create_reminder',
        message: 'call dentist',
        reminderTime: '2026-12-24T17:00:00'
      });

      const response = await post('/', { command: 'remind me at 5pm', space: 'work' });
      const { data, description } = await response.json();

      expect(data.reminderTime).toBe('2026-12-24T08:00:00.000Z');
      expect(description).toContain('Dec 24, 2026, 5:00');
    });
  });

  it.each(['create_task', 'create_inbox_item'])(
    'should keep every captured field when %s goes to the inbox',
    async (action) => {
      const values = createInsertSpy();

      const response = await post('/execute', {
        action,
        data: {
          title: 'Check docs',
          deadline: '2026-12-28T00:00:00+09:00',
          priority: 'high',
          labels: ['docs'],
          link: 'https://example.com'
        },
        space: 'work'
      });

      expect(response.status).toBe(200);
      expect(values).toHaveBeenCalledWith({
        title: 'Check docs',
        description: JSON.stringify({
          priority: 'high',
          deadline: '2026-12-28T00:00:00+09:00',
          labels: ['docs'],
          link: 'https://example.com'
        }),
        space: 'work',
        source: 'command',
        userId: 'user-1'
      });
    }
  );

  it('should save to a real space when the client asks for auto', async () => {
    const values = createInsertSpy();

    const response = await post('/execute', {
      action: 'create_inbox_item',
      data: { title: 'Buy milk' },
      space: 'auto'
    });

    expect(response.status).toBe(200);
    expect(values).toHaveBeenCalledWith(expect.objectContaining({ space: 'work' }));
  });

  describe('choosing where a parsed task goes', () => {
    const mockBoards = () =>
      vi
        .mocked(db.select)
        .mockReturnValueOnce(
          createMockQueryBuilder([
            {
              id: 'b-home',
              name: 'Home',
              description: null,
              space: 'personal',
              columnOrder: ['c-todo', 'c-done']
            }
          ])
        )
        .mockReturnValueOnce(
          createMockQueryBuilder([
            { id: 'c-done', name: 'Done', boardId: 'b-home' },
            { id: 'c-todo', name: 'To Do', boardId: 'b-home' }
          ])
        );

    const parse = async (intent: Record<string, unknown>, space = 'auto') => {
      mockBoards();
      mockIntent({ action: 'create_task', title: 'Buy milk', ...intent });
      const response = await post('/', { command: 'buy milk', space });
      return response.json();
    };

    it('should return the space of the chosen board', async () => {
      const { data } = await parse({ boardId: 'b-home', columnId: 'c-todo', directToBoard: true });

      expect(data).toMatchObject({ space: 'personal', columnId: 'c-todo', directToBoard: true });
      expect(promptText()).toContain('"space": "personal"');
    });

    it('should fall back to the open column when the parser invents a column', async () => {
      const { data } = await parse({ boardId: 'b-home', columnId: 'made-up' });

      expect(data).toMatchObject({ boardId: 'b-home', columnId: 'c-todo' });
    });

    it('should use the inbox when the parser invents a board', async () => {
      const { data, description } = await parse({ boardId: 'nope', columnId: 'made-up' });

      expect(data.directToBoard).toBe(false);
      expect(data).not.toHaveProperty('columnId');
      expect(description).toContain('your inbox');
    });

    it('should stay in the space the client asked for', async () => {
      const { data } = await parse({ space: 'personal' }, 'work');

      expect(data.space).toBe('work');
    });
  });

  it('should keep the text when the parser does not answer', async () => {
    vi.mocked(commandProcessor.generate).mockRejectedValue(new Error('timeout'));

    const response = await post('/', { command: 'buy milk', space: 'work' });

    expect(await response.json()).toMatchObject({
      action: 'create_inbox_item',
      data: { title: 'buy milk' }
    });
    expect(commandProcessor.generate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ abortSignal: expect.any(AbortSignal) })
    );
  });

  describe('adding a task straight to a board', () => {
    const data = {
      title: 'Deploy',
      deadline: '2026-12-28T15:00:00',
      link: 'https://example.com',
      directToBoard: true,
      boardId: 'board-from-ai',
      columnId: 'col-1'
    };

    it('should set reminders and refresh open screens', async () => {
      const dueDate = new Date('2026-12-28T06:00:00Z');
      const task = { id: 't1', columnId: 'col-1', title: 'Deploy', userId: 'user-1', dueDate };
      const values = createInsertSpy(task);
      vi.mocked(db.select).mockReturnValue(createMockQueryBuilder([{ boardId: 'board-1' }]));

      const response = await post('/execute', { action: 'create_task', data, space: 'work' });

      expect(await response.json()).toMatchObject({ success: true, boardId: 'board-1' });
      expect(values).toHaveBeenCalledWith({
        title: 'Deploy',
        columnId: 'col-1',
        userId: 'user-1',
        description: null,
        priority: null,
        dueDate,
        labels: [],
        metadata: { link: 'https://example.com' }
      });
      expect(mockSyncReminders).toHaveBeenCalledWith(
        expect.objectContaining({ taskId: 't1', dueDate })
      );
      expect(wsManager.broadcastToUser).toHaveBeenCalledWith('user-1', {
        type: 'task-update',
        data: { taskId: 't1', columnId: 'col-1', action: 'created' }
      });
    });

    it('should refuse a column the user does not own', async () => {
      const values = createInsertSpy();

      const response = await post('/execute', { action: 'create_task', data, space: 'work' });

      expect(response.status).toBe(404);
      expect(values).not.toHaveBeenCalled();
    });
  });

  it('should execute complete_task by updating explicit completion state', async () => {
    const task = {
      id: 'task-1',
      title: 'Fix agenda',
      userId: 'user-1',
      columnId: 'col-1'
    };
    const currentColumn = { id: 'col-1', boardId: 'board-1', name: 'To Do' };
    const boardColumns = [
      { id: 'col-1', name: 'To Do' },
      { id: 'col-done', name: 'Done' }
    ];
    const updatedTask = { ...task, columnId: 'col-done' };
    const updateBuilder = createMockUpdateBuilder([updatedTask]);
    const setSpy = (updateBuilder as unknown as { set: ReturnType<typeof vi.fn> }).set;

    vi.mocked(db.select)
      .mockReturnValueOnce(createMockQueryBuilder([task]))
      .mockReturnValueOnce(createMockQueryBuilder([currentColumn]))
      .mockReturnValueOnce(createMockQueryBuilder(boardColumns));
    vi.mocked(db.update).mockReturnValueOnce(updateBuilder);

    const response = await app.handle(
      new Request('http://localhost/command/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'complete_task',
          data: { taskRef: 'Fix agenda' },
          space: 'work'
        })
      })
    );

    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data.columnId).toBe('col-done');
    expect(setSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        columnId: 'col-done'
      })
    );
  });
});
