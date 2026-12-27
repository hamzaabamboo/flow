import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TasksPage from '../tasks/+Page';
import { QuickAddDialog } from '../../components/QuickAdd/QuickAddDialog';
import { SpaceContext } from '../../contexts/SpaceContext';
import { DialogProvider } from '../../utils/useDialogs';
import { ToasterProvider } from '../../contexts/ToasterProvider';
import { getMockFn, getMockRoute, mockApi } from '../../test/mocks/api';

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

const WithQuickAdd = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <TasksPage />
      <button onClick={() => setOpen(true)}>Open Quick Add</button>
      <QuickAddDialog open={open} onOpenChange={setOpen} />
    </>
  );
};

describe('TasksPage', () => {
  let tasks: unknown[];
  let personalTasks: unknown[];

  const renderPage = (page = <TasksPage />) =>
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <SpaceContext.Provider value={space}>
          <DialogProvider>{page}</DialogProvider>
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

  it('should save only the edited fields of the dialog', async () => {
    tasks = [
      task('1', { labels: ['hobby'], link: 'https://a.example', recurringPattern: 'weekly' })
    ];
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    renderPage();

    await user.click(await screen.findByText('Task 1'));
    await user.click(await screen.findByLabelText('Remove label hobby'));
    await user.click(screen.getByRole('button', { name: /Update Task/i }));

    await waitFor(() => expect(sentUpdates()).toHaveLength(1));
    expect(sentUpdates()[0]).toEqual({ url: '/api/tasks/1', body: { labels: [] } });
  });

  it('should create a task from Quick Add options and leave the task opened before alone', async () => {
    const create = getMockRoute(mockApi.api.tasks).post;
    create.mockResolvedValue({ data: { id: 'new' }, error: null });
    tasks = [task('1', { labels: ['hobby'], dueDate: '2026-12-30T00:00:00Z' })];
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    renderPage(<WithQuickAdd />);

    await user.click(await screen.findByText('Task 1'));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByText('Open Quick Add'));
    await user.type(await screen.findByLabelText('Task title'), 'Buy strings');
    await user.click(screen.getByRole('button', { name: 'More options' }));
    await user.click(await screen.findByRole('button', { name: /Create Task/ }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0]).toMatchObject({ title: 'Buy strings', priority: null });
    expect(sentUpdates()).toEqual([]);
  });

  it('should complete the listed date of a repeating task', async () => {
    tasks = [task('1', { recurringPattern: 'weekly', instanceDate: '2026-12-31' })];
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    renderPage();

    const patch = vi.fn().mockResolvedValue({ data: {}, error: null });
    getMockFn(mockApi.api.tasks).mockReturnValueOnce({ patch } as never);

    await user.click(await screen.findByRole('checkbox', { name: /Complete task/ }));

    expect(mockApi.api.tasks).toHaveBeenLastCalledWith({ id: '1' });
    expect(patch).toHaveBeenCalledWith({ completed: true, instanceDate: '2026-12-31' });
  });

  it('should tick at once and give the reason when the board refuses', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    renderPage(
      <ToasterProvider>
        <TasksPage />
      </ToasterProvider>
    );
    const answer = { refuse: (_value: unknown) => {} };
    const patch = () => new Promise((resolve) => Object.assign(answer, { refuse: resolve }));
    getMockFn(mockApi.api.tasks).mockReturnValueOnce({ patch } as never);

    const box = await screen.findByRole('checkbox', { name: /Complete task/ });
    await user.click(box);
    await waitFor(() => expect(box).toBeChecked());

    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => {})));
    answer.refuse({ data: null, error: { value: { error: 'This board has no Done column.' } } });
    expect(await screen.findByText('This board has no Done column.')).toBeInTheDocument();
    expect(box).not.toBeChecked();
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
