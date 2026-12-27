import { describe, it, expect, vi, beforeEach, Mock } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import BoardPage from '../board/@boardId/+Page';
import { SpaceContext } from '../../contexts/SpaceContext';
import { usePageContext } from 'vike-react/usePageContext';
import { navigate } from 'vike/client/router';
import type { PageContext } from 'vike/types';
import { DialogProvider } from '../../utils/useDialogs';
import { ToasterProvider } from '../../contexts/ToasterProvider';
import { mockApi, getMockFn, getMockRoute } from '../../test/mocks/api';

// Mock vike-react/usePageContext
vi.mock('vike-react/usePageContext', () => ({
  usePageContext: vi.fn()
}));

// Mock vike/client/router
vi.mock('vike/client/router', () => ({
  navigate: vi.fn()
}));

// Mock API using shared mocks
vi.mock('../../api/client', async () => {
  const mocks = await import('../../test/mocks/api');
  return {
    api: mocks.mockApi
  };
});

const mockSpaceContext = {
  currentSpace: 'personal' as const,
  setCurrentSpace: vi.fn(),
  toggleSpace: vi.fn()
};

// Helper to wrap component with necessary providers
const renderWithProviders = (ui: React.ReactElement) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false
      }
    }
  });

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

describe('BoardPage', () => {
  const mockBoard = {
    id: 'b1',
    name: 'Main Board',
    space: 'personal',
    columns: [
      { id: 'c1', name: 'To Do', boardId: 'b1', position: 0 },
      { id: 'c2', name: 'In Progress', boardId: 'b1', position: 1 }
    ]
  };

  const mockTasks = [
    { id: 't1', title: 'Task 1', columnId: 'c1' },
    { id: 't2', title: 'Task 2', columnId: 'c2' }
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(usePageContext).mockReturnValue({
      routeParams: { boardId: 'b1' }
    } as unknown as PageContext);

    const boardsRoute = getMockRoute(mockApi.api.boards);

    // Create stable mock objects for the board API
    const boardApiMock = {
      get: vi.fn().mockResolvedValue({ data: mockBoard, error: null }),
      summary: {
        get: vi.fn().mockResolvedValue({ data: { summary: 'Board Summary' }, error: null })
      },
      patch: vi.fn().mockResolvedValue({ data: mockBoard, error: null }),
      delete: vi.fn().mockResolvedValue({ data: {}, error: null })
    };

    getMockFn(boardsRoute).mockImplementation((params?: Record<string, unknown>) => {
      if (params && (params.id || params.boardId)) {
        return boardApiMock;
      }
      return {
        get: vi.fn().mockResolvedValue({ data: [mockBoard], error: null }),
        post: vi.fn().mockResolvedValue({ data: mockBoard, error: null })
      };
    });

    boardsRoute.get.mockResolvedValue({ data: [mockBoard], error: null });

    const tasksRoute = getMockRoute(mockApi.api.tasks);
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json(mockTasks)))
    );

    getMockFn((tasksRoute['auto-organize'] as { post: Mock }).post).mockResolvedValue({
      data: {
        suggestions: [
          {
            taskId: 't1',
            details: { type: 'column_move', suggestedColumnId: 'c2' },
            reason: 'Better fit'
          }
        ],
        summary: 'Auto organize summary',
        totalTasksAnalyzed: 2
      },
      error: null
    });
  });

  it('should render board and tasks', async () => {
    renderWithProviders(<BoardPage />);

    expect(await screen.findByRole('heading', { name: 'Main Board' })).toBeInTheDocument();
    expect(document.title).toBe('Main Board · HamFlow');
    expect(screen.getByRole('tab', { name: 'To Do 1' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'In Progress 1' })).toBeInTheDocument();
    expect(screen.getByText('Task 1')).toBeInTheDocument();
    expect(screen.getByText('Task 2')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      '/api/tasks?boardId=b1&sortBy=createdAt&sortOrder=asc',
      { credentials: 'include' }
    );
  });

  it('should offer a retry instead of an empty board when tasks fail to load', async () => {
    const user = userEvent.setup();
    vi.mocked(fetch).mockResolvedValueOnce(new Response('', { status: 500 }));
    renderWithProviders(<BoardPage />);

    await user.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Task 1')).toBeInTheDocument();
  });

  it.each([
    [
      'its new board',
      { data: { id: 'moved', boardId: 'b2' }, error: null },
      '/board/b2?task=moved'
    ],
    ['this board when it is gone', { data: null, error: { status: 404 } }, '/']
  ])('should follow a linked task to %s', async (_name, answer, target) => {
    vi.mocked(usePageContext).mockReturnValue({
      routeParams: { boardId: 'b1' },
      urlParsed: { search: { task: 'moved' } }
    } as unknown as PageContext);
    getMockFn(getMockRoute(mockApi.api.tasks)).mockReturnValue({
      get: vi.fn().mockResolvedValue(answer)
    });
    renderWithProviders(<BoardPage />);

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(target, {
        overwriteLastHistoryEntry: true,
        keepScrollPosition: true
      })
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should go back to the boards list', async () => {
    const user = userEvent.setup();
    renderWithProviders(<BoardPage />);

    await user.click(await screen.findByLabelText('Back to boards'));

    expect(navigate).toHaveBeenCalledWith('/boards');
  });

  it('should show "Board not found" if board is null', async () => {
    const boardsRoute = getMockRoute(mockApi.api.boards);
    getMockFn(boardsRoute).mockImplementation((params?: Record<string, unknown>) => {
      if (params && (params.id || params.boardId)) {
        return {
          get: vi.fn().mockResolvedValue({ data: null, error: { status: 404 } })
        };
      }
      return {
        get: vi.fn().mockResolvedValue({ data: [mockBoard], error: null })
      };
    });

    renderWithProviders(<BoardPage />);

    expect(await screen.findByRole('heading', { name: 'Board not found' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to Boards' })).toBeInTheDocument();
  });

  it('should handle "Auto Organize" click', async () => {
    const user = userEvent.setup();
    renderWithProviders(<BoardPage />);

    await screen.findByRole('heading', { name: 'Main Board' });

    const autoBtn = screen.getByRole('button', { name: /Auto Organize/i });
    await user.click(autoBtn);

    expect(await screen.findByText('Auto organize summary')).toBeInTheDocument();
  });

  it('should handle "Copy Board Summary"', async () => {
    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', {
      clipboard: {
        writeText: writeTextMock
      }
    });

    renderWithProviders(<BoardPage />);

    await screen.findByRole('heading', { name: 'Main Board' });

    const optionsBtn = screen.getByLabelText('Board options');
    await user.click(optionsBtn);

    const copyBtn = await screen.findByText('Copy Board Summary');
    await user.click(copyBtn);

    expect(writeTextMock).toHaveBeenCalledWith('Board Summary');
  });

  it('should handle "Auto Organize" failure', async () => {
    const user = userEvent.setup();
    const tasksRoute = getMockRoute(mockApi.api.tasks);
    getMockFn((tasksRoute['auto-organize'] as { post: Mock }).post).mockResolvedValue({
      data: null,
      error: { message: 'AI failed' }
    });

    renderWithProviders(<BoardPage />);
    await screen.findByRole('heading', { name: 'Main Board' });

    const autoBtn = screen.getByRole('button', { name: /Auto Organize/i });
    await user.click(autoBtn);

    // Error handled silently or via toast
  });

  it('should open "Edit Board" dialog', async () => {
    const user = userEvent.setup();
    renderWithProviders(<BoardPage />);

    await screen.findByRole('heading', { name: 'Main Board' });

    const optionsBtn = screen.getByLabelText('Board options');
    await user.click(optionsBtn);

    const editBtn = await screen.findByRole('menuitem', { name: /Edit Board/i });
    await user.click(editBtn);

    expect(await screen.findByRole('heading', { name: /Edit Board/i })).toBeInTheDocument();
  });
});
