import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TasksPage from '../tasks/+Page';
import { SpaceContext } from '../../contexts/SpaceContext';
import { DialogProvider } from '../../utils/useDialogs';
import { getMockRoute, mockApi } from '../../test/mocks/api';

vi.mock('vike/client/router', () => ({ navigate: vi.fn() }));
vi.mock('../../api/client', async () => {
  const mocks = await import('../../test/mocks/api');
  return { api: mocks.mockApi };
});

const space = { currentSpace: 'work' as const, setCurrentSpace: vi.fn(), toggleSpace: vi.fn() };
const boards = [{ id: 'b1', name: 'Home', columns: [{ id: 'c1', name: 'To Do' }] }];

const task = (id: string, extra = {}) => ({
  id,
  title: `Task ${id}`,
  boardId: 'b1',
  boardName: 'Home',
  boardSpace: 'work',
  columnId: 'c1',
  columnName: 'To Do',
  completed: false,
  labels: [],
  subtasks: [],
  ...extra
});

describe('TasksPage', () => {
  let tasks: unknown[];
  let personalTasks: unknown[];

  const renderPage = () =>
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <SpaceContext.Provider value={space}>
          <DialogProvider>
            <TasksPage />
          </DialogProvider>
        </SpaceContext.Provider>
      </QueryClientProvider>
    );

  const sentUpdates = () =>
    vi
      .mocked(fetch)
      .mock.calls.filter(([, init]) => init?.method === 'PATCH')
      .map(([url, init]) => ({ url, body: JSON.parse(init?.body as string) }));

  beforeEach(() => {
    tasks = [task('1')];
    personalTasks = [];
    getMockRoute(mockApi.api.boards).get.mockResolvedValue({ data: boards, error: null });
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.startsWith('/api/boards')) return Promise.resolve(Response.json(boards));
        const isOtherSpace = url === '/api/tasks?space=personal';
        return Promise.resolve(Response.json(isOtherSpace ? personalTasks : tasks));
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });

  it('should save every field of the edit dialog', async () => {
    tasks = [
      task('1', { labels: ['hobby'], link: 'https://a.example', recurringPattern: 'weekly' })
    ];
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    renderPage();

    await user.click(await screen.findByText('Task 1'));
    await user.click(await screen.findByLabelText('Remove label hobby'));
    await user.click(screen.getByRole('button', { name: /Update Task/i }));

    await waitFor(() => expect(sentUpdates()).toHaveLength(1));
    expect(sentUpdates()[0]).toMatchObject({
      url: '/api/tasks/1',
      body: {
        title: 'Task 1',
        columnId: 'c1',
        labels: [],
        link: 'https://a.example',
        recurringPattern: 'weekly',
        dueDate: null
      }
    });
  });

  it('should complete the listed date of a repeating task', async () => {
    tasks = [task('1', { recurringPattern: 'weekly', instanceDate: '2026-12-31' })];
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    renderPage();

    await user.click(await screen.findByRole('checkbox', { name: /Complete task/ }));

    await waitFor(() =>
      expect(sentUpdates()).toEqual([
        { url: '/api/tasks/1', body: { completed: true, instanceDate: '2026-12-31' } }
      ])
    );
  });

  it('should open with the filters from the address', async () => {
    window.history.replaceState({}, '', '/tasks?search=milk&status=active');
    tasks = [task('milk'), task('milk done', { completed: true }), task('bread')];
    renderPage();

    expect(await screen.findByText('Task milk')).toBeInTheDocument();
    expect(screen.queryByText('Task milk done')).not.toBeInTheDocument();
    expect(screen.queryByText('Task bread')).not.toBeInTheDocument();
  });

  it('should point to matches in the other space', async () => {
    personalTasks = [task('milk'), task('oat milk'), task('bread')];
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    renderPage();

    await user.type(await screen.findByLabelText('Search tasks'), 'milk');
    await user.click(await screen.findByRole('button', { name: '2 more in your personal space' }));

    expect(space.toggleSpace).toHaveBeenCalled();
  });

  it('should ignore a board filter that belongs to another space', async () => {
    window.history.replaceState({}, '', '/tasks?board=board-of-the-other-space');
    renderPage();

    expect(await screen.findByText('Task 1')).toBeInTheDocument();
  });

  it('should show a long list in steps', async () => {
    tasks = Array.from({ length: 60 }, (_, index) => task(String(index)));
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    renderPage();

    expect(await screen.findAllByRole('checkbox', { name: /Complete task/ })).toHaveLength(50);
    await user.click(screen.getByRole('button', { name: 'Show more (10 left)' }));

    expect(screen.queryByRole('button', { name: /Show more/ })).not.toBeInTheDocument();
  }, 30_000);

  it('should show ten tasks of each board first in the board view', async () => {
    tasks = Array.from({ length: 12 }, (_, index) => task(String(index)));
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Boards' }));
    expect(screen.getAllByText(/^Task \d+$/)).toHaveLength(10);

    await user.click(screen.getByRole('button', { name: 'Show 2 more' }));
    expect(screen.getAllByText(/^Task \d+$/)).toHaveLength(12);
  });
});
