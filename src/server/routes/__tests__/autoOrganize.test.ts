import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Elysia } from 'elysia';
import { autoOrganizeRoutes } from '../autoOrganize';
import { db } from '../../db';
import { autoOrganizer } from '../../../mastra/agents/autoOrganizer';
import { GenerateTextResult } from 'ai';
import { asMock } from '../../../test/mocks/api';

interface MockQueryBuilder {
  from: () => MockQueryBuilder;
  where: () => MockQueryBuilder;
  leftJoin: () => MockQueryBuilder;
  limit: () => MockQueryBuilder;
  orderBy: () => MockQueryBuilder;
  then: (resolve: (value: unknown) => void) => Promise<void>;
  // Drizzle internal properties to satisfy type checking
  _brand: 'PgSelect';
  [Symbol.toStringTag]: string;
}

const createMockQueryBuilder = (resolvedValue: unknown): MockQueryBuilder => {
  const builder = {
    from: () => builder,
    where: () => builder,
    leftJoin: () => builder,
    limit: () => builder,
    orderBy: () => builder,
    // oxlint-disable-next-line unicorn/no-thenable
    then: (resolve: (value: unknown) => void) => Promise.resolve(resolvedValue).then(resolve),
    _brand: 'PgSelect' as const,
    [Symbol.toStringTag]: 'PgSelect'
  };
  return asMock<MockQueryBuilder>(builder);
};

vi.mock('../../auth/withAuth', async () => {
  const { Elysia: MockElysia } = await import('elysia');
  return {
    withAuth: () => new MockElysia().derive({ as: 'global' }, () => ({ user: { id: 'user-1' } }))
  };
});

vi.mock('../../db', () => ({
  db: {
    select: vi.fn(),
    from: vi.fn(),
    where: vi.fn(),
    leftJoin: vi.fn(),
    transaction: vi.fn((cb) =>
      cb({
        update: vi.fn(() => createMockQueryBuilder([])),
        delete: vi.fn(() => createMockQueryBuilder([]))
      })
    )
  }
}));

// Mock mastra agent
vi.mock('../../../mastra/agents/autoOrganizer', () => ({
  autoOrganizer: {
    generate: vi.fn()
  },
  AutoOrganizeOutputSchema: {}
}));

const moveSuggestion = (taskId: string, suggestedColumnId: string) => ({
  taskId,
  taskTitle: 'made up',
  reason: 'r',
  confidence: 90,
  details: { type: 'column_move', currentColumnName: 'made up', suggestedColumnId }
});

describe('Auto Organize Routes', () => {
  let app: { handle: (request: Request) => Promise<Response> };

  beforeEach(() => {
    vi.clearAllMocks();
    asMock(db.select).mockReturnValue(createMockQueryBuilder([]));

    const mockAiResult: Partial<GenerateTextResult<any, any>> = {
      text: JSON.stringify({
        summary: 'AI Summary',
        suggestions: [
          {
            taskId: 't1',
            reason: 'Reason',
            confidence: 90,
            details: { type: 'column_move', currentColumnId: 'c1', suggestedColumnId: 'c2' }
          }
        ]
      }),
      steps: []
    };

    asMock(autoOrganizer.generate).mockResolvedValue(mockAiResult);

    app = new Elysia()
      .onError(({ error }) => {
        console.error('AUTO_ORG_ERROR', error);
        return { error: error instanceof Error ? error.message : String(error) };
      })
      .decorate('db', db)
      .derive(() => ({ user: { id: 'user-1' } }))
      .use(autoOrganizeRoutes);
  });

  it('POST / should return suggestions', async () => {
    const apiMock = db;
    asMock(apiMock.select)
      .mockReturnValueOnce(createMockQueryBuilder([{ id: 'b1', name: 'B1', space: 'work' }]))
      .mockReturnValueOnce(createMockQueryBuilder([{ id: 'c1', name: 'C1', boardId: 'b1' }]))
      .mockReturnValueOnce(
        createMockQueryBuilder([{ id: 't1', title: 'T', columnId: 'c1', columnName: 'C1' }])
      );

    const res = await app.handle(
      new Request('http://localhost/tasks/auto-organize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ space: 'work' })
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.summary).toBe('AI Summary');
  });

  it('should exclude tasks in semantic completion columns from analysis context', async () => {
    const apiMock = db;
    asMock(apiMock.select)
      .mockReturnValueOnce(createMockQueryBuilder([{ id: 'b1', name: 'B1', space: 'work' }]))
      .mockReturnValueOnce(createMockQueryBuilder([{ id: 'c1', name: 'C1', boardId: 'b1' }]))
      .mockReturnValueOnce(
        createMockQueryBuilder([
          { id: 'active-task', title: 'Active', columnId: 'c1', columnName: 'To Do' },
          { id: 'completed-task', title: 'Completed', columnId: 'c1', columnName: 'Completed' }
        ])
      );

    const res = await app.handle(
      new Request('http://localhost/tasks/auto-organize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ space: 'work' })
      })
    );

    expect(res.status).toBe(200);
    const generateCall = asMock(autoOrganizer.generate).mock.calls.at(-1);
    const content = generateCall?.[0]?.[0]?.content as string;

    expect(content).toContain('active-task');
    expect(content).not.toContain('completed-task');
  });

  it('should only suggest changes to real tasks and columns, once each', async () => {
    asMock(autoOrganizer.generate).mockResolvedValueOnce({
      text: JSON.stringify({
        summary: 's',
        suggestions: [
          moveSuggestion('t1', 'doing'),
          moveSuggestion('t1', 'doing'),
          moveSuggestion('t1', 'todo'),
          moveSuggestion('t1', 'no-such-column'),
          moveSuggestion('no-such-task', 'doing'),
          { taskId: 't1', reason: 'r', confidence: 90 }
        ]
      })
    });
    asMock(db.select)
      .mockReturnValueOnce(createMockQueryBuilder([{ id: 'b1', name: 'Home', space: 'work' }]))
      .mockReturnValueOnce(
        createMockQueryBuilder([
          { id: 'todo', name: 'To Do', boardId: 'b1' },
          { id: 'doing', name: 'Doing', boardId: 'b1' }
        ])
      )
      .mockReturnValueOnce(
        createMockQueryBuilder([
          { id: 't1', title: 'Real title', columnId: 'todo', columnName: 'To Do', boardId: 'b1' }
        ])
      );

    const res = await app.handle(
      new Request('http://localhost/tasks/auto-organize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ space: 'work' })
      })
    );

    expect((await res.json()).suggestions).toEqual([
      expect.objectContaining({
        taskId: 't1',
        taskTitle: 'Real title',
        details: expect.objectContaining({
          currentColumnName: 'To Do',
          suggestedBoardName: 'Home',
          suggestedColumnName: 'Doing'
        })
      })
    ]);
  });

  it('should leave repeating tasks out, because they always look overdue', async () => {
    asMock(db.select)
      .mockReturnValueOnce(createMockQueryBuilder([{ id: 'b1', name: 'B1', space: 'work' }]))
      .mockReturnValueOnce(createMockQueryBuilder([{ id: 'c1', name: 'C1', boardId: 'b1' }]))
      .mockReturnValueOnce(
        createMockQueryBuilder([
          { id: 'one-off', columnId: 'c1', columnName: 'To Do' },
          { id: 'every-week', columnId: 'c1', columnName: 'To Do', recurringPattern: 'weekly' }
        ])
      );

    await app.handle(
      new Request('http://localhost/tasks/auto-organize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ space: 'work' })
      })
    );

    const content = asMock(autoOrganizer.generate).mock.calls.at(-1)?.[0]?.[0]?.content as string;
    expect(content).toContain('one-off');
    expect(content).not.toContain('every-week');
  });
});
