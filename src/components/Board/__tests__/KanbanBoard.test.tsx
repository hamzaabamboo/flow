import { useState } from 'react';
import { render, screen, waitFor, within, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, Mock } from 'vitest';
import { userEvent } from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { KanbanBoard } from '../KanbanBoard';
import { SpaceContext } from '../../../contexts/SpaceContext';
import { DialogProvider } from '../../../utils/useDialogs';
import type { BoardWithColumns, Task } from '../../../shared/types';
import { mockApi, getMockRoute, getMockFn } from '../../../test/mocks/api';

// Correctly mock using dynamic import to avoid hoisting issues
vi.mock('../../../api/client', async () => {
  const mocks = await import('../../../test/mocks/api');
  return {
    api: mocks.mockApi
  };
});

vi.mock('vike/client/router', () => ({ navigate: vi.fn() }));

const mockSpaceContext = {
  currentSpace: 'work' as const,
  spaces: [],
  setSpaces: vi.fn(),
  setCurrentSpace: vi.fn(),
  getSpaceById: vi.fn(),
  toggleSpace: vi.fn()
};

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false },
    mutations: { retry: false }
  }
});

const ToasterProvider = ({ children }: { children: React.ReactNode }) => <>{children}</>;

const renderWithProviders = (ui: React.ReactElement) => {
  return render(
    <QueryClientProvider client={queryClient}>
      <SpaceContext.Provider value={mockSpaceContext}>
        <ToasterProvider>
          <DialogProvider>{ui}</DialogProvider>
        </ToasterProvider>
      </SpaceContext.Provider>
    </QueryClientProvider>
  );
};

// Interface for captured DndProps to avoid 'any'
interface DndProps {
  children: React.ReactNode;
  onDragStart: (event: unknown) => void;
  onDragOver: (event: unknown) => void;
  onDragEnd: (event: unknown) => void;
}

// Mock DndContext to capture props
vi.mock('@dnd-kit/core', async () => {
  const actual = (await vi.importActual('@dnd-kit/core')) as unknown as object;
  return {
    ...actual,
    DndContext: (props: DndProps) => {
      (globalThis as unknown as { lastDndProps: DndProps }).lastDndProps = props;
      return <div data-testid="dnd-context">{props.children}</div>;
    },
    // Mock sensors to avoid initialization issues
    useSensor: vi.fn(),
    useSensors: vi.fn(),
    PointerSensor: vi.fn()
  };
});

describe('KanbanBoard', () => {
  const mockBoard: BoardWithColumns = {
    id: 'board-1',
    name: 'Work Board',
    space: 'work',
    columnOrder: ['col-1'],
    columns: [
      {
        id: 'col-1',
        name: 'To Do',
        position: 0,
        taskOrder: [],
        boardId: 'board-1',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
    ]
  };

  const mockTasks: Task[] = [
    {
      id: 'task-1',
      title: 'Task 1',
      columnId: 'col-1',
      priority: 'high',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      completed: false
    }
  ];

  it('should open the linked task on the tab of its column', async () => {
    const [toDo] = mockBoard.columns;
    const board = {
      ...mockBoard,
      columnOrder: ['col-1', 'col-2'],
      columns: [toDo, { ...toDo, id: 'col-2', name: 'In Progress' }]
    };
    const linked = { ...mockTasks[0], id: 'task-2', title: 'Half done', columnId: 'col-2' };
    const onLinkedTaskOpened = vi.fn();
    const Refetching = () => {
      const [title, setTitle] = useState('Half done');
      return (
        <>
          <button type="button" onClick={() => setTitle('Changed meanwhile')}>
            Refetch
          </button>
          <KanbanBoard
            board={board}
            tasks={[...mockTasks, { ...linked, title }]}
            linkedTaskId="task-2"
            onLinkedTaskOpened={onLinkedTaskOpened}
          />
        </>
      );
    };
    renderWithProviders(<Refetching />);

    expect(await screen.findByDisplayValue('Half done')).toBeInTheDocument();
    expect(new URLSearchParams(window.location.search).get('column')).toBe('col-2');
    act(() => screen.getByText('Refetch').click());
    expect(onLinkedTaskOpened).toHaveBeenCalledTimes(1);
    window.history.replaceState({}, '', '/');
  });

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient.clear();

    // Setup implementation using type-safe helpers
    const tasksRoute = getMockRoute(mockApi.api.tasks);
    const columnsRoute = getMockRoute(mockApi.api.columns);
    const boardsRoute = getMockRoute(mockApi.api.boards);

    const itemMock = {
      patch: vi.fn().mockResolvedValue({ data: {}, error: null }),
      delete: vi.fn().mockResolvedValue({ data: { success: true }, error: null }),
      get: vi.fn(),
      post: vi.fn()
    };

    getMockFn(tasksRoute).mockReturnValue(itemMock);
    getMockFn(columnsRoute).mockReturnValue(itemMock);

    boardsRoute.get.mockResolvedValue({ data: [mockBoard], error: null });
  });

  it('should render board columns and tasks', () => {
    renderWithProviders(<KanbanBoard board={mockBoard} tasks={mockTasks} />);
    const column = within(screen.getByRole('region', { name: 'To Do' }));
    expect(column.getByText('1')).toBeInTheDocument();
    expect(column.getByText('Task 1')).toBeInTheDocument();
  });

  it('should handle column editing (rename)', async () => {
    const user = userEvent.setup();
    const columnsRoute = getMockRoute(mockApi.api.columns);
    const mockPatch = vi.fn().mockResolvedValue({ data: {}, error: null });
    getMockFn(columnsRoute).mockReturnValue({
      patch: mockPatch,
      get: vi.fn(),
      post: vi.fn(),
      delete: vi.fn()
    });

    renderWithProviders(<KanbanBoard board={mockBoard} tasks={mockTasks} />);

    await user.click(screen.getByLabelText(/Column options/i));

    const editBtn = await screen.findByRole('menuitem', { name: /Edit Column/i });
    await user.click(editBtn);

    const dialog = await screen.findByRole('dialog');
    const input = within(dialog).getByDisplayValue('To Do');
    await user.clear(input);
    await user.type(input, 'New Name');

    await user.click(within(dialog).getByRole('button', { name: 'Save Changes' }));

    expect(mockPatch).toHaveBeenCalledWith(expect.objectContaining({ name: 'New Name' }));
  });

  it('should handle adding a new column', async () => {
    const user = userEvent.setup();
    const columnsRoute = getMockRoute(mockApi.api.columns);
    columnsRoute.post.mockResolvedValue({ data: { id: 'col-2', name: 'Done' }, error: null });

    renderWithProviders(<KanbanBoard board={mockBoard} tasks={mockTasks} />);

    await user.click(screen.getByText(/Add Column/i));

    const dialog = await screen.findByRole('dialog');
    const input = within(dialog).getByPlaceholderText(/Enter column name/i);
    await user.type(input, 'Done');

    await user.click(within(dialog).getByRole('button', { name: /Create Column/i }));

    expect(columnsRoute.post).toHaveBeenCalledWith(expect.objectContaining({ name: 'Done' }));
  });

  it('should handle column deletion', async () => {
    const user = userEvent.setup();
    const columnsRoute = getMockRoute(mockApi.api.columns);
    const mockDelete = vi.fn().mockResolvedValue({ data: { success: true }, error: null });
    getMockFn(columnsRoute).mockReturnValue({
      delete: mockDelete,
      patch: vi.fn(),
      get: vi.fn(),
      post: vi.fn()
    });

    renderWithProviders(<KanbanBoard board={mockBoard} tasks={[]} />);

    await user.click(screen.getByLabelText(/Column options/i));
    const deleteBtn = await screen.findByRole('menuitem', { name: /Delete Column/i });
    await user.click(deleteBtn);

    const confirmBtn = await screen.findByRole('button', { name: /Delete/i });
    await user.click(confirmBtn);

    expect(mockDelete).toHaveBeenCalled();
  });

  it('should ask before deleting a task', async () => {
    const user = userEvent.setup();
    const mockDelete = vi.fn().mockResolvedValue({ data: { success: true }, error: null });
    getMockFn(getMockRoute(mockApi.api.tasks)).mockReturnValue({
      delete: mockDelete,
      patch: vi.fn(),
      get: vi.fn(),
      post: vi.fn()
    });

    renderWithProviders(<KanbanBoard board={mockBoard} tasks={mockTasks} />);

    await user.click(screen.getByLabelText(/Task actions/i));
    await user.click(await screen.findByRole('menuitem', { name: /Delete/i }));
    expect(mockDelete).not.toHaveBeenCalled();

    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(mockDelete).toHaveBeenCalled());
  });

  describe('dragging', () => {
    const column = (id: string, name: string) => ({ ...mockBoard.columns[0], id, name });
    const board: BoardWithColumns = {
      ...mockBoard,
      columnOrder: ['todo', 'done'],
      columns: [column('todo', 'To Do'), column('done', 'Done')]
    };
    const task = (id: string, columnId: string): Task => ({
      ...mockTasks[0],
      id,
      title: id,
      columnId
    });
    const tasks = [task('a', 'todo'), task('b', 'todo'), task('x', 'done')];

    const dnd = () => (globalThis as unknown as { lastDndProps: DndProps }).lastDndProps;
    const drag = async (activeId: string, overIds: string[]) => {
      const active = { id: activeId };
      await act(async () => dnd().onDragStart({ active }));
      for (const id of overIds) {
        // oxlint-disable-next-line no-await-in-loop
        await act(async () => dnd().onDragOver({ active, over: { id } }));
      }
      await act(async () => dnd().onDragEnd({ active, over: { id: overIds.at(-1) } }));
    };

    const reorderRoute = (route: unknown) =>
      getMockFn((getMockRoute(route) as unknown as { reorder: { post: Mock } }).reorder.post);
    const reorderTasks = () => reorderRoute(mockApi.api.tasks);
    const reorderColumns = () => reorderRoute(mockApi.api.columns);

    beforeEach(() => {
      reorderTasks().mockResolvedValue({ data: {}, error: null });
      reorderColumns().mockResolvedValue({ data: {}, error: null });
      renderWithProviders(<KanbanBoard board={board} tasks={tasks} />);
    });

    it('should save one move when a card is dropped, not while it passes over cards', async () => {
      await drag('a', ['b', 'done', 'x']);

      expect(reorderTasks()).toHaveBeenCalledExactlyOnceWith({
        columnId: 'done',
        taskIds: ['a', 'x']
      });
    });

    it('should reorder a card within its column', async () => {
      await drag('a', ['b']);

      expect(reorderTasks()).toHaveBeenCalledExactlyOnceWith({
        columnId: 'todo',
        taskIds: ['b', 'a']
      });
    });

    it('should save nothing when a card is put back', async () => {
      await drag('a', ['done', 'a']);

      expect(reorderTasks()).not.toHaveBeenCalled();
    });

    it('should reorder columns', async () => {
      await drag('todo', ['done']);

      expect(reorderColumns()).toHaveBeenCalledExactlyOnceWith({
        boardId: 'board-1',
        columnOrder: ['done', 'todo']
      });
      expect(reorderTasks()).not.toHaveBeenCalled();
    });

    it('should move a card to another column from its menu', async () => {
      const user = userEvent.setup({ pointerEventsCheck: 0 });
      const card = within(screen.getByRole('group', { name: 'a' }));
      await user.click(card.getByLabelText('Task actions'));
      await user.click(await screen.findByRole('menuitem', { name: 'Move to Done' }));

      expect(reorderTasks()).toHaveBeenCalledExactlyOnceWith({
        columnId: 'done',
        taskIds: ['x', 'a']
      });
    });

    it.each([
      ['a', 'Move Down', 'Move Up'],
      ['b', 'Move Up', 'Move Down']
    ])('should change the order of card %s with %s', async (name, action, missing) => {
      const user = userEvent.setup({ pointerEventsCheck: 0 });
      const card = within(screen.getByRole('group', { name }));
      await user.click(card.getByLabelText('Task actions'));
      const item = await screen.findByRole('menuitem', { name: action });
      expect(screen.queryByRole('menuitem', { name: missing })).not.toBeInTheDocument();
      await user.click(item);

      expect(reorderTasks()).toHaveBeenCalledExactlyOnceWith({
        columnId: 'todo',
        taskIds: ['b', 'a']
      });
    });

    it('should move a column one place from its menu', async () => {
      const user = userEvent.setup({ pointerEventsCheck: 0 });
      const column = within(screen.getByRole('region', { name: 'To Do' }));
      await user.click(column.getByLabelText('Column options'));
      expect(screen.queryByRole('menuitem', { name: 'Move Column Left' })).not.toBeInTheDocument();
      await user.click(await screen.findByRole('menuitem', { name: 'Move Column Right' }));

      expect(reorderColumns()).toHaveBeenCalledExactlyOnceWith({
        boardId: 'board-1',
        columnOrder: ['done', 'todo']
      });
    });

    it('should show one column per tab on the phone, starting with the open work', async () => {
      const user = userEvent.setup({ pointerEventsCheck: 0 });
      const isShown = (name: string) =>
        screen.getByRole('region', { name }).getAttribute('data-selected');

      expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['To Do2', 'Done1']);
      expect([isShown('To Do'), isShown('Done')]).toEqual(['true', 'false']);

      await user.click(screen.getByRole('tab', { name: /Done/ }));
      expect([isShown('To Do'), isShown('Done')]).toEqual(['false', 'true']);
      window.history.replaceState({}, '', '/');
    });

    it('should open a card with Enter and step through cards with the arrows', async () => {
      const user = userEvent.setup({ pointerEventsCheck: 0 });
      screen.getByRole('group', { name: 'a' }).focus();
      await user.keyboard('{ArrowDown}');
      expect(screen.getByRole('group', { name: 'b' })).toHaveFocus();

      await user.keyboard('{Enter}');
      expect(await screen.findByDisplayValue('b')).toBeInTheDocument();
    });
  });

  it('should give the focus back to the card menu after closing the dialog it opened', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    renderWithProviders(<KanbanBoard board={mockBoard} tasks={mockTasks} />);

    const menu = screen.getByLabelText('Task actions');
    await user.click(menu);
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }));
    await screen.findByDisplayValue('Task 1');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(menu).toHaveFocus());
  });

  it('should not offer an order for finished cards, which are sorted by date', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const columns = [{ ...mockBoard.columns[0], name: 'Done' }];
    const tasks = [mockTasks[0], { ...mockTasks[0], id: 'task-2', title: 'Task 2' }];
    renderWithProviders(<KanbanBoard board={{ ...mockBoard, columns }} tasks={tasks} />);

    await user.click(screen.getAllByLabelText('Task actions')[0]);
    await screen.findByRole('menuitem', { name: 'Edit' });
    expect(screen.queryByRole('menuitem', { name: /Move (Up|Down)/ })).not.toBeInTheDocument();
  });

  it('should show a column that is missing from the saved order', () => {
    const columns = [...mockBoard.columns, { ...mockBoard.columns[0], id: 'lost', name: 'Lost' }];
    renderWithProviders(<KanbanBoard board={{ ...mockBoard, columns }} tasks={[]} />);
    const lost = within(screen.getByRole('region', { name: 'Lost' }));
    expect(lost.getByText('No tasks')).toBeInTheDocument();
  });

  it('should send only edited fields, including cleared ones', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const mockPatch = vi.fn().mockResolvedValue({ data: {}, error: null });
    getMockFn(getMockRoute(mockApi.api.tasks)).mockReturnValue({
      patch: mockPatch,
      delete: vi.fn(),
      get: vi.fn(),
      post: vi.fn()
    });
    const task: Task = {
      ...mockTasks[0],
      dueDate: '2026-12-31T03:00:00.000Z',
      link: 'https://a.example',
      recurringPattern: 'weekly',
      subtasks: [{ id: 's1', taskId: 'task-1', title: 'Pack', completed: true, order: 0 }]
    };

    renderWithProviders(<KanbanBoard board={mockBoard} tasks={[task]} />);
    await user.click(screen.getByText('Task 1'));
    await user.click(await screen.findByLabelText('Clear due date'));
    await user.clear(screen.getByDisplayValue('https://a.example'));
    await user.click(screen.getByRole('button', { name: /Update Task/i }));

    expect(mockPatch.mock.calls).toEqual([[{ dueDate: null, link: null }]]);
  });

  it('should handle task duplication', async () => {
    const user = userEvent.setup();
    const tasksRoute = getMockRoute(mockApi.api.tasks);
    getMockFn(tasksRoute).mockReturnValue({
      get: vi.fn().mockResolvedValue({ data: mockTasks[0], error: null }),
      patch: vi.fn(),
      delete: vi.fn(),
      post: vi.fn()
    });
    tasksRoute.post.mockResolvedValue({ data: { id: 'new-t' }, error: null });

    renderWithProviders(<KanbanBoard board={mockBoard} tasks={mockTasks} />);

    await user.click(screen.getByLabelText('Task actions'));

    const duplicateBtn = await screen.findByRole('menuitem', { name: /Duplicate/i });
    await user.click(duplicateBtn);

    await waitFor(() =>
      expect(tasksRoute.post).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Task 1 (Copy)'
        })
      )
    );
  });
});
