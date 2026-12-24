import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { userEvent } from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BoardDialog } from '../BoardDialog';
import type { Board } from '../../../shared/types';
import { ToasterContext } from '../../../contexts/ToasterContext';
import { SpaceContext } from '../../../contexts/SpaceContext';
import { DialogProvider } from '../../../utils/useDialogs';
import { navigate } from 'vike/client/router';
import { mockApi, getMockRoute, getMockFn } from '../../../test/mocks/api';

// Mock dependencies
vi.mock('../../../api/client', async () => {
  const mocks = await import('../../../test/mocks/api');
  return {
    api: mocks.mockApi
  };
});

vi.mock('vike/client/router', () => ({
  navigate: vi.fn()
}));

const mockSpaceContext = {
  currentSpace: 'work' as const,
  spaces: [],
  setSpaces: vi.fn(),
  setCurrentSpace: vi.fn(),
  getSpaceById: vi.fn(),
  toggleSpace: vi.fn()
};

const mockToasterContext = {
  toast: vi.fn()
};

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false },
    mutations: { retry: false }
  }
});

const renderWithProviders = (ui: React.ReactElement) => {
  return render(
    <QueryClientProvider client={queryClient}>
      <SpaceContext.Provider value={mockSpaceContext}>
        <ToasterContext.Provider value={mockToasterContext}>
          <DialogProvider>{ui}</DialogProvider>
        </ToasterContext.Provider>
      </SpaceContext.Provider>
    </QueryClientProvider>
  );
};

describe('BoardDialog', () => {
  const onOpenChange = vi.fn();
  const onSuccess = vi.fn();
  const mockPatch = vi.fn();
  const mockDelete = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient.clear();

    const boardsRoute = getMockRoute(mockApi.api.boards);

    const itemMock = {
      patch: mockPatch.mockResolvedValue({ data: { data: { id: 'b1' } }, error: null }),
      delete: mockDelete.mockResolvedValue({ data: {}, error: null }),
      get: vi.fn(),
      post: vi.fn()
    };

    getMockFn(boardsRoute).mockReturnValue(itemMock);
    boardsRoute.post.mockResolvedValue({
      data: { success: true, data: { id: 'b1' } },
      error: null
    });
  });

  it('should render create mode correctly', () => {
    renderWithProviders(<BoardDialog open={true} onOpenChange={onOpenChange} />);

    expect(screen.getByText('Create New Board')).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/e.g., Engineering/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create Board/i })).toBeInTheDocument();
  });

  it('should render edit mode correctly', () => {
    const mockBoard: Board = {
      id: 'b1',
      name: 'Existing Board',
      description: 'Desc',
      space: 'work',
      columnOrder: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    renderWithProviders(<BoardDialog open={true} onOpenChange={onOpenChange} board={mockBoard} />);

    expect(screen.getByText('Edit Board')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Existing Board')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Desc')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Changes/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete Board/i })).toBeInTheDocument();
  });

  it('should handle board creation', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <BoardDialog open={true} onOpenChange={onOpenChange} onSuccess={onSuccess} />
    );

    await user.type(screen.getByPlaceholderText(/e.g., Engineering/i), 'New Board');
    await user.click(screen.getByRole('button', { name: /Create Board/i }));

    expect(mockApi.api.boards.post).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'New Board',
        space: 'work'
      })
    );
    expect(onSuccess).toHaveBeenCalledWith('b1');
    expect(mockToasterContext.toast).toHaveBeenCalledWith(
      'Board created successfully',
      expect.any(Object)
    );
  });

  it('should handle board update', async () => {
    const user = userEvent.setup();
    const mockBoard: Board = {
      id: 'b1',
      name: 'Existing Board',
      description: 'Old text',
      space: 'work',
      columnOrder: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    renderWithProviders(<BoardDialog open={true} onOpenChange={onOpenChange} board={mockBoard} />);

    const nameInput = screen.getByDisplayValue('Existing Board');
    await user.clear(nameInput);
    await user.type(nameInput, 'Updated Name');
    await user.clear(screen.getByDisplayValue('Old text'));

    await user.click(screen.getByRole('button', { name: /Save Changes/i }));

    expect(mockPatch).toHaveBeenCalledWith({ name: 'Updated Name', description: '' });
    expect(mockToasterContext.toast).toHaveBeenCalledWith(
      'Board updated successfully',
      expect.any(Object)
    );
  });

  it('should keep typed text when the board changes in the background', async () => {
    const user = userEvent.setup();
    const board: Board = {
      id: 'b1',
      name: 'Existing Board',
      description: '',
      space: 'work',
      columnOrder: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const Harness = () => {
      const [shown, setShown] = useState(board);
      return (
        <>
          <button onClick={() => setShown({ ...board, updatedAt: '2030-01-01T00:00:00Z' })}>
            Change elsewhere
          </button>
          <BoardDialog open={true} onOpenChange={onOpenChange} board={shown} />
        </>
      );
    };
    renderWithProviders(<Harness />);
    await user.type(screen.getByDisplayValue('Existing Board'), ' renamed');
    fireEvent.click(screen.getByText('Change elsewhere'));
    expect(screen.getByDisplayValue('Existing Board renamed')).toBeInTheDocument();
  });

  it('should handle board deletion', async () => {
    const user = userEvent.setup();
    const mockBoard: Board = {
      id: 'b1',
      name: 'Existing Board',
      space: 'work',
      columnOrder: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    renderWithProviders(<BoardDialog open={true} onOpenChange={onOpenChange} board={mockBoard} />);

    await user.click(screen.getByRole('button', { name: /Delete Board/i }));
    expect(await screen.findByText(/"Existing Board" and every task on it/)).toBeInTheDocument();
    expect(mockDelete).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(mockDelete).toHaveBeenCalled());
    expect(mockApi.api.boards).toHaveBeenCalledWith({ boardId: 'b1' });
    expect(navigate).toHaveBeenCalledWith('/boards');
    expect(mockToasterContext.toast).toHaveBeenCalledWith(
      'Board deleted successfully',
      expect.any(Object)
    );
  });

  it('should handle creation error', async () => {
    const user = userEvent.setup();
    getMockFn(mockApi.api.boards.post).mockResolvedValue({ data: null, error: { value: 'Fail' } });

    renderWithProviders(<BoardDialog open={true} onOpenChange={onOpenChange} />);

    await user.type(screen.getByPlaceholderText(/e.g., Engineering/i), 'New Board');
    await user.click(screen.getByRole('button', { name: /Create Board/i }));

    expect(mockToasterContext.toast).toHaveBeenCalledWith(
      'Failed to create board',
      expect.any(Object)
    );
  });

  it('should create one board when Enter is pressed twice', async () => {
    const { post } = getMockRoute(mockApi.api.boards);
    post.mockReturnValue(new Promise(() => {}));
    renderWithProviders(<BoardDialog open={true} onOpenChange={onOpenChange} />);

    const input = screen.getByLabelText('Board Name');
    fireEvent.change(input, { target: { value: 'Trips' } });
    fireEvent.submit(input.closest('form')!);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Create Board/ })).toBeDisabled()
    );
    fireEvent.submit(input.closest('form')!);

    expect(post).toHaveBeenCalledTimes(1);
  });
});
