import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Elysia } from 'elysia';
import { limitAiUse } from '../../utils/ai-limit';
import { autoOrganizeRoutes } from '../autoOrganize';
import { chatRoutes } from '../chat';
import { commandRoutes } from '../command';

const model = vi.hoisted(() => ({ generate: vi.fn() }));

vi.mock('../../db', () => ({ db: {} }));
vi.mock('../../auth/withAuth', async () => {
  const { Elysia: MockElysia } = await import('elysia');
  return {
    withAuth: () =>
      new MockElysia().derive({ as: 'global' }, () => ({ user: { id: 'u1' }, db: {} }))
  };
});
vi.mock('../../../mastra/agents/autoOrganizer', () => ({ autoOrganizer: model }));
vi.mock('../../../mastra/agents/chatAssistant', () => ({ chatAssistant: model }));
vi.mock('../../../mastra/agents/commandProcessor', () => ({ commandProcessor: model }));

const app = new Elysia().use(autoOrganizeRoutes).use(chatRoutes).use(commandRoutes);

describe('routes that ask the AI model', () => {
  beforeAll(() => {
    for (let count = 0; count < 30; count++) {
      limitAiUse({ user: { id: 'u1' }, set: { headers: {} } });
    }
  });

  it.each([
    ['/chat', { message: 'hello', space: 'work' }],
    ['/command', { command: 'add a task', space: 'work' }],
    ['/tasks/auto-organize', { space: 'work' }]
  ])('%s stops at the limit', async (path, body) => {
    const response = await app.handle(
      new Request(`http://localhost${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
    );

    expect(await response.json()).toEqual({
      error: expect.stringContaining('The assistant answers 30 requests per minute')
    });
    expect(response.status).toBe(429);
    expect(model.generate).not.toHaveBeenCalled();
  });
});
