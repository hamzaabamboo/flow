import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import AgendaPage from '../index/+Page';
import { SpaceContext } from '../../contexts/SpaceContext';
import { api } from '../../api/client';
import { DialogProvider } from '../../utils/useDialogs';
import { ToasterProvider } from '../../contexts/ToasterProvider';
import { addDays } from 'date-fns';
import { asMock } from '../../test/mocks/api';
import type { CalendarEvent } from '../../shared/types/calendar';
import { toJstDateKey } from '../../shared/utils/timezone';

// Mock vike-react/usePageContext
vi.mock('vike-react/usePageContext', () => ({
  usePageContext: vi.fn(() => ({ urlPathname: '/' }))
}));

// Mock API client
vi.mock('../../api/client', async () => {
  const mocks = await import('../../test/mocks/api');
  return {
    api: mocks.mockApi
  };
});

const { openQuickAdd } = vi.hoisted(() => ({ openQuickAdd: vi.fn() }));
vi.mock('../../components/QuickAdd/openQuickAdd', () => ({ openQuickAdd }));

function TestProviders({
  children,
  queryClient,
  currentSpace
}: {
  children: ReactNode;
  queryClient: QueryClient;
  currentSpace: 'work' | 'personal';
}) {
  const spaceValue = useMemo(
    () => ({
      currentSpace,
      setCurrentSpace,
      toggleSpace: vi.fn()
    }),
    [currentSpace]
  );

  return (
    <QueryClientProvider client={queryClient}>
      <SpaceContext.Provider value={spaceValue}>
        <ToasterProvider>
          <DialogProvider>{children}</DialogProvider>
        </ToasterProvider>
      </SpaceContext.Provider>
    </QueryClientProvider>
  );
}

const renderWithProviders = (ui: ReactElement, currentSpace: 'work' | 'personal' = 'personal') => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false }
    }
  });

  return render(
    <TestProviders queryClient={queryClient} currentSpace={currentSpace}>
      {ui}
    </TestProviders>
  );
};

const today = toJstDateKey(new Date());
const event = (
  id: string,
  title: string,
  dueDate?: string,
  extra: Partial<CalendarEvent> = {}
) => ({
  id,
  title,
  dueDate,
  type: 'task',
  completed: false,
  space: 'personal',
  ...extra
});

const showEvents = (events: unknown[]) =>
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(() => Promise.resolve(Response.json(events)))
  );

const rowOf = async (title: string) =>
  (await screen.findByText(title)).closest('[data-task-row]') as HTMLElement;

const setCurrentSpace = vi.fn();
const neverAnswers = () => new Promise<never>(() => {});

describe('AgendaPage', () => {
  const reschedule = vi.fn();
  const patch = vi.fn();
  const split = vi.fn();
  const changeInstance = vi.fn();
  const getTask = vi.fn();

  const weekly = event('series', 'Take out trash', '2020-01-06T08:00:00+09:00', {
    recurringPattern: 'weekly',
    instanceDate: '2020-01-06'
  });

  beforeEach(() => {
    window.history.replaceState({}, '', '/');
    vi.clearAllMocks();
    showEvents([
      event('e1', 'Task 1', `${today}T23:58:00+09:00`),
      event('e2', 'Overdue Task', '2020-01-01T10:00:00Z')
    ]);

    const ok = { data: {}, error: null };
    reschedule.mockResolvedValue(ok);
    patch.mockResolvedValue(ok);
    changeInstance.mockResolvedValue(ok);
    split.mockResolvedValue({ data: { newTask: { id: 'later-dates' } }, error: null });
    getTask.mockImplementation((id: string) => ({
      data: { id, title: 'Saved title', description: '', link: 'https://example.com/live' },
      error: null
    }));

    const apiMock = api.api;
    Object.assign(apiMock.calendar, { reschedule: { post: reschedule } });
    asMock(apiMock.habits.get).mockResolvedValue({
      data: [{ id: 'h1', name: 'Water Plants', completedToday: false, space: 'personal' }],
      error: null
    });
    asMock(apiMock.boards.get).mockResolvedValue({ data: [], error: null });
    asMock(apiMock.tasks).mockImplementation(({ id }: { id: string }) => ({
      get: async () => getTask(id),
      patch: (body: unknown) => patch(id, body),
      delete: vi.fn().mockResolvedValue(ok),
      split: { post: (body: unknown) => split(id, body) },
      instances: ({ date }: { date: string }) => ({
        put: (body: unknown) => changeInstance(id, date, body)
      })
    }));
    asMock(apiMock.tasks.post).mockResolvedValue({ data: { id: 'new-t' }, error: null });
    asMock(apiMock.tasks['auto-organize'].post).mockResolvedValue({
      data: { suggestions: [], summary: 'Auto organize summary', totalTasksAnalyzed: 0 },
      error: null
    });
  });

  it('should render agenda items and habits', async () => {
    renderWithProviders(<AgendaPage />);
    expect(await screen.findByText('Task 1')).toBeInTheDocument();
    expect(await screen.findByText('Water Plants')).toBeInTheDocument();
  });

  it('should toggle habit completion for the selected day', async () => {
    const user = userEvent.setup();
    const logMock = vi.fn().mockResolvedValue({ data: {}, error: null });
    asMock(api.api.habits).mockImplementation(() => ({ log: { post: logMock } }));

    renderWithProviders(<AgendaPage />);
    await user.click(await screen.findByText('Water Plants'));
    expect(logMock).toHaveBeenCalledWith({ date: today, completed: true });
  });

  it('should complete a task from today and from the overdue list', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AgendaPage />);
    await user.click(await screen.findByLabelText('Complete task: Task 1'));
    expect(patch).toHaveBeenCalledWith('e1', { completed: true });
    await user.click(await screen.findByLabelText('Complete task: Overdue Task'));
    expect(patch).toHaveBeenCalledWith('e2', { completed: true });
  });

  it('should complete only the clicked date of a repeating task', async () => {
    const user = userEvent.setup();
    showEvents([weekly]);
    renderWithProviders(<AgendaPage />);
    await user.click(await screen.findByLabelText('Complete task: Take out trash'));
    expect(patch).toHaveBeenCalledWith('series', { completed: true, instanceDate: '2020-01-06' });
  });

  it('should undo a completed task from the message, for one date of a repeating task too', async () => {
    const user = userEvent.setup();
    showEvents([event('e1', 'Task 1', `${today}T23:58:00+09:00`, { columnId: 'waiting' }), weekly]);
    renderWithProviders(<AgendaPage />);

    await user.click(await screen.findByLabelText('Complete task: Task 1'));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(patch).toHaveBeenLastCalledWith('e1', { columnId: 'waiting' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull());

    await user.click(await screen.findByLabelText('Complete task: Take out trash'));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() =>
      expect(patch).toHaveBeenLastCalledWith('series', {
        completed: false,
        instanceDate: '2020-01-06'
      })
    );
    expect(patch).toHaveBeenCalledTimes(4);
  });

  it('should say so when a task cannot be opened without a connection', async () => {
    const user = userEvent.setup();
    getTask.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')));
    renderWithProviders(<AgendaPage />);
    await user.click(await screen.findByText('Task 1'));
    expect(await screen.findByText('Failed to open task')).toBeInTheDocument();
  });

  it('should keep the list when a later refresh fails', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AgendaPage />);
    const checkbox = await screen.findByLabelText('Complete task: Task 1');
    const failing = vi.fn(() => Promise.resolve(new Response('', { status: 502 })));
    vi.stubGlobal('fetch', failing);
    await user.click(checkbox);
    await waitFor(() => expect(failing).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText('Overdue Task')).toBeInTheDocument());
    expect(screen.queryByText(/could not be loaded/)).toBeNull();
  });

  it('should say so when a task could not be saved', async () => {
    const user = userEvent.setup();
    patch.mockResolvedValue({ data: null, error: { status: 500 } });
    renderWithProviders(<AgendaPage />);
    await user.click(await screen.findByLabelText('Complete task: Task 1'));
    expect(await screen.findByText('Failed to update "Task 1"')).toBeInTheDocument();
  });

  it('should handle view mode toggle', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AgendaPage />);
    await screen.findByText('Task 1');
    await user.click(screen.getByRole('button', { name: 'Week' }));
    expect(await screen.findByRole('heading', { name: 'Week' })).toBeInTheDocument();
  });

  it('should offer Quick Add on an empty day', async () => {
    const user = userEvent.setup();
    showEvents([]);
    renderWithProviders(<AgendaPage />);
    await user.click(await screen.findByRole('button', { name: 'Add task' }));
    expect(openQuickAdd).toHaveBeenCalled();
  });

  it('should put today before overdue work and name the page after the day', async () => {
    renderWithProviders(<AgendaPage />);
    await screen.findByText('Task 1');
    const sections = screen.getAllByRole('heading', { level: 2 }).map((node) => node.textContent);
    expect(sections.slice(0, 2)).toEqual(['Today', 'Overdue']);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(document.title).toBe('Today · HamFlow');
  });

  it('should let the owner retry when loading fails', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 500 })));
    renderWithProviders(<AgendaPage />);
    const retry = await screen.findByRole('button', { name: 'Retry' });
    showEvents([event('e1', 'Task 1', `${today}T23:58:00+09:00`)]);
    await user.click(retry);
    expect(await screen.findByText('Task 1')).toBeInTheDocument();
  });

  it('should carry over one date of a repeating task without touching the series', async () => {
    const user = userEvent.setup();
    showEvents([weekly]);
    renderWithProviders(<AgendaPage />);

    const row = await rowOf('Take out trash');
    await user.click(within(row).getByLabelText('Task actions'));
    await user.click(await screen.findByRole('menuitem', { name: 'Carry Over' }));
    await user.click(await screen.findByRole('button', { name: 'Carry over' }));

    expect(reschedule).toHaveBeenCalledWith({
      items: [{ taskId: 'series', instanceDate: '2020-01-06', dueDate: expect.any(String) }],
      mergeMissed: true,
      joinTargetDay: true
    });
    expect(toJstDateKey(reschedule.mock.calls[0][0].items[0].dueDate)).toBe(today);
    expect(patch).not.toHaveBeenCalled();
  });

  it('should move a task to tomorrow at its own time and take it back', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const dueDate = `${today}T23:58:00+09:00`;
    showEvents([event('e1', 'Task 1', dueDate)]);
    renderWithProviders(<AgendaPage />);

    const row = await rowOf('Task 1');
    await user.click(within(row).getByLabelText('Task actions'));
    await user.click(await screen.findByRole('menuitem', { name: 'Move to Tomorrow' }));

    const tomorrow = new Date(new Date(dueDate).getTime() + 86_400_000).toISOString();
    expect(reschedule).toHaveBeenCalledWith({
      items: [{ taskId: 'e1', instanceDate: undefined, dueDate: tomorrow }],
      mergeMissed: false,
      joinTargetDay: true
    });

    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith('e1', { dueDate: new Date(dueDate).toISOString() })
    );
  });

  it('should undo two moves together', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    showEvents([
      event('e1', 'Task 1', `${today}T23:58:00+09:00`),
      event('e2', 'Task 2', `${today}T23:58:00+09:00`)
    ]);
    renderWithProviders(<AgendaPage />);

    const moveToTomorrow = async (title: string) => {
      const row = await rowOf(title);
      await user.click(within(row).getByLabelText('Task actions'));
      await user.click(await screen.findByRole('menuitem', { name: 'Move to Tomorrow' }));
      await screen.findByRole('button', { name: /^Undo/ });
    };
    await moveToTomorrow('Task 1');
    await moveToTomorrow('Task 2');

    await user.click(await screen.findByRole('button', { name: 'Undo 2 moves' }));
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(2));
    expect(patch.mock.calls.map(([id]) => id)).toEqual(['e1', 'e2']);
  });

  it('should withdraw the undo of a move once the task is edited', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    showEvents([event('e1', 'Task 1', `${today}T23:58:00+09:00`)]);
    renderWithProviders(<AgendaPage />);

    const row = await rowOf('Task 1');
    await user.click(within(row).getByLabelText('Task actions'));
    await user.click(await screen.findByRole('menuitem', { name: 'Move to Tomorrow' }));
    await screen.findByRole('button', { name: 'Undo' });

    await user.click(await screen.findByText('Task 1', { selector: '[data-task-row] *' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Title'), ' edited');
    await user.click(within(dialog).getByRole('button', { name: 'Update Task' }));

    await waitFor(() => expect(patch).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull());
  });

  it('should show moves and ticks at once and take them back when saving fails', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const saving = { fail: neverAnswers as () => unknown };
    const waiting = () =>
      new Promise((resolve) => {
        saving.fail = () => resolve({ data: null, error: { status: 500 } });
      });
    renderWithProviders(<AgendaPage />);

    const row = await rowOf('Task 1');
    const habit = await screen.findByRole('checkbox', { name: 'Water Plants' });
    vi.stubGlobal('fetch', vi.fn(neverAnswers));
    asMock(api.api.habits.get).mockImplementation(neverAnswers);

    reschedule.mockImplementation(waiting);
    await user.click(within(row).getByLabelText('Task actions'));
    await user.click(await screen.findByRole('menuitem', { name: 'Move to Tomorrow' }));
    await waitFor(() => expect(screen.queryByText('Task 1')).not.toBeInTheDocument());
    saving.fail();
    expect(await screen.findByText('Task 1')).toBeInTheDocument();

    asMock(api.api.habits).mockReturnValue({ log: { post: waiting } });
    await user.click(habit);
    await waitFor(() => expect(habit).toBeChecked());
    saving.fail();
    await waitFor(() => expect(habit).not.toBeChecked());
  });

  it('should say what is due in the other space and switch with one tap', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (!url.startsWith('/api/stats/badges')) return Promise.resolve(Response.json([]));
        return Promise.resolve(Response.json({ agenda: url.endsWith('space=work') ? 3 : 0 }));
      })
    );
    const { unmount } = renderWithProviders(<AgendaPage />, 'personal');
    await user.click(await screen.findByRole('button', { name: '3 more today in Work' }));
    expect(setCurrentSpace).toHaveBeenCalledWith('work');
    unmount();

    const noLine = renderWithProviders(<AgendaPage />, 'work');
    await screen.findByText('Nothing due today');
    expect(screen.queryByText(/more today in/)).not.toBeInTheDocument();
    noLine.unmount();

    window.history.replaceState({}, '', '/?date=2099-01-05');
    renderWithProviders(<AgendaPage />, 'personal');
    await screen.findByText(/Nothing due on/);
    expect(screen.queryByText(/more today in/)).not.toBeInTheDocument();
  });

  it('should carry over a task that was due earlier today', async () => {
    const user = userEvent.setup();
    showEvents([event('early', 'Morning call', `${today}T00:00:01+09:00`)]);
    renderWithProviders(<AgendaPage />);

    const row = await rowOf('Morning call');
    await user.click(within(row).getByLabelText('Task actions'));
    await user.click(await screen.findByRole('menuitem', { name: 'Carry Over' }));
    await user.click(await screen.findByRole('button', { name: 'Carry over' }));
    expect(reschedule).toHaveBeenCalledWith(
      expect.objectContaining({ items: [expect.objectContaining({ taskId: 'early' })] })
    );
  });

  it('should skip one date of a repeating task', async () => {
    const user = userEvent.setup();
    showEvents([weekly]);
    renderWithProviders(<AgendaPage />);

    await user.click(within(await rowOf('Take out trash')).getByLabelText('Task actions'));
    await user.click(await screen.findByRole('menuitem', { name: 'Skip This Date' }));
    expect(changeInstance).toHaveBeenCalledWith('series', '2020-01-06', { action: 'skip' });
  });

  it('should keep the series date when only the title of a repeating task changes', async () => {
    const user = userEvent.setup();
    getTask.mockImplementation((id: string) => ({
      data: { id, title: 'Take out trash', recurringPattern: 'weekly' },
      error: null
    }));
    showEvents([{ ...weekly, title: 'Trash with a one-time title' }]);
    renderWithProviders(<AgendaPage />);

    await user.click(await screen.findByText('Trash with a one-time title'));
    const dialog = await screen.findByRole('dialog');
    const title = within(dialog).getByDisplayValue('Take out trash');
    await user.type(title, ' bags');
    await user.click(within(dialog).getByRole('button', { name: 'Update Task' }));

    expect(patch).toHaveBeenCalledWith('series', { title: 'Take out trash bags' });
    expect(patch.mock.calls[0][1]).not.toHaveProperty('dueDate');
  });

  it.each([
    ['Only Mon, Jan 6', () => reschedule],
    ['Mon, Jan 6 and all later dates', () => split]
  ])('should ask which dates move and apply "%s"', async (choice, target) => {
    const user = userEvent.setup();
    getTask.mockImplementation((id: string) => ({
      data: { id, title: 'Take out trash', recurringPattern: 'weekly' },
      error: null
    }));
    showEvents([weekly]);
    renderWithProviders(<AgendaPage />);

    await user.click(await screen.findByText('Take out trash'));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Tomorrow 9 AM' }));
    await user.click(within(dialog).getByRole('button', { name: 'Update Task' }));
    expect(patch).not.toHaveBeenCalled();

    await user.click(await screen.findByRole('button', { name: choice }));
    await vi.waitFor(() => expect(target()).toHaveBeenCalled());
  });

  it('should open the saved task with its link', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AgendaPage />);
    await user.click(await screen.findByText('Task 1'));
    expect(await screen.findByDisplayValue('Saved title')).toBeInTheDocument();
    expect(screen.getByDisplayValue('https://example.com/live')).toBeInTheDocument();
  });

  it('should create a task from an external event', async () => {
    const user = userEvent.setup();
    showEvents([event('ext-1', 'External Meet', `${today}T23:58:00+09:00`, { type: 'external' })]);
    renderWithProviders(<AgendaPage />);

    const row = (await screen.findByText('External Meet')).closest('[data-task-row]');
    await user.click(within(row as HTMLElement).getByRole('button', { name: /Create Task/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Create New Task')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Create Task' }));

    expect(asMock(api.api.tasks.post)).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'External Meet' })
    );
    expect(patch).not.toHaveBeenCalled();
  });

  it('should display upcoming tasks', async () => {
    showEvents([event('up-1', 'Future Task', addDays(new Date(), 2).toISOString())]);
    renderWithProviders(<AgendaPage />);
    await userEvent.click(await screen.findByRole('button', { name: /Upcoming and unscheduled/ }));
    expect(await screen.findByText('Future Task')).toBeInTheDocument();
  });

  it('should bucket agenda tasks relative to the selected date', async () => {
    window.history.replaceState({}, '', '/?date=2026-04-07');
    showEvents([
      event('over-1', 'Selected Date Overdue', '2026-04-06T00:00:00.000Z'),
      event('today-1', 'Selected Date Today', '2026-04-07T00:00:00.000Z'),
      event('up-1', 'Selected Date Upcoming', '2026-04-09T00:00:00.000Z')
    ]);
    renderWithProviders(<AgendaPage />);

    expect(await screen.findByText('Selected Date Overdue')).toBeInTheDocument();
    expect(screen.getByText('Selected Date Today')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Upcoming and unscheduled/ }));
    expect(await screen.findByText('Selected Date Upcoming')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Tuesday, April 7/);
  });

  it('should show auto-organize suggestions', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AgendaPage />);
    await user.click(screen.getByRole('button', { name: 'Auto organize' }));
    expect(await screen.findByText('Auto organize summary')).toBeInTheDocument();
  });
});
