import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import InboxPage from '../inbox/+Page';
import { useSpace } from '../../contexts/SpaceContext';

// oxlint-disable-next-line no-unassigned-import
import '@testing-library/jest-dom';

// Mock vike navigation
const mockNavigate = vi.fn();
vi.mock('vike/client/router', () => ({
  navigate: (...args: unknown[]) => mockNavigate(...args)
}));

// Mock SpaceContext
vi.mock('../../contexts/SpaceContext', () => ({
  useSpace: vi.fn(() => ({
    currentSpace: 'work'
  }))
}));

// Mock ToasterContext
const mockToast = vi.fn();
vi.mock('../../contexts/ToasterContext', () => ({
  useToaster: () => ({
    toast: (...args: unknown[]) => mockToast(...args)
  })
}));

// Mock Dialogs (useDialogs)
const mockConfirm = vi.fn();
vi.mock('../../utils/useDialogs', () => ({
  useDialogs: () => ({
    confirm: (...args: unknown[]) => mockConfirm(...args)
  })
}));

// Mock API
const mockInboxGet = vi.fn();
const mockBoardsGet = vi.fn();
const mockConvertPost = vi.fn();
const mockDeletePost = vi.fn();

vi.mock('../../api/client', () => ({
  api: {
    api: {
      inbox: Object.assign(
        (_params: unknown) => ({
          // If nested routes needing ID
        }),
        {
          get: (...args: unknown[]) => mockInboxGet(...args),
          convert: { post: (...args: unknown[]) => mockConvertPost(...args) },
          delete: { post: (...args: unknown[]) => mockDeletePost(...args) }
        }
      ),
      boards: {
        get: (...args: unknown[]) => mockBoardsGet(...args)
      }
    }
  }
}));

const listed = (...ids: string[]) => ({
  data: ids.map((id) => ({
    id,
    title: `Item ${id}`,
    source: 'command',
    createdAt: new Date().toISOString()
  })),
  error: null
});

describe('InboxPage Integration', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
    });

    // Default Mocks
    mockInboxGet.mockResolvedValue({ data: [], error: null });
    mockBoardsGet.mockResolvedValue({
      data: [{ id: 'b1', name: 'Board 1', columns: [{ id: 'c1', name: 'Todo' }] }],
      error: null
    });
    mockConvertPost.mockResolvedValue({ data: { success: true }, error: null });
    mockDeletePost.mockResolvedValue({ data: { success: true }, error: null });
    mockConfirm.mockResolvedValue(true);
  });

  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);

  it('should render empty state when no items', async () => {
    render(<InboxPage />, { wrapper });

    await waitFor(() => {
      expect(screen.getByText('Your work inbox is empty')).toBeInTheDocument();
    });
  });

  it('should list inbox items', async () => {
    mockInboxGet.mockResolvedValue({
      data: [
        { id: 'i1', title: 'Inbox Item 1', source: 'command', createdAt: new Date().toISOString() },
        { id: 'i2', title: 'Inbox Item 2', source: 'email', createdAt: new Date().toISOString() }
      ],
      error: null
    });

    render(<InboxPage />, { wrapper });

    await waitFor(() => {
      expect(screen.getByText('Inbox Item 1')).toBeInTheDocument();
      expect(screen.getByText('Inbox Item 2')).toBeInTheDocument();
    });
  });

  it('should offer a retry instead of an empty inbox when loading fails', async () => {
    mockInboxGet.mockResolvedValueOnce({ data: null, error: { status: 500 } });
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<InboxPage />, { wrapper });

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your inbox.');
    expect(screen.queryByText(/inbox is empty/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Your work inbox is empty')).toBeInTheDocument();
  });

  it('should select and clear an item with its checkbox', async () => {
    mockInboxGet.mockResolvedValue({
      data: [{ id: 'i1', title: 'Inbox Item 1', source: null, createdAt: '2026-12-24T01:00:00Z' }],
      error: null
    });
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<InboxPage />, { wrapper });

    const checkbox = await screen.findByRole('checkbox', { name: 'Select Inbox Item 1' });
    await user.click(checkbox);
    expect(screen.getByText('Move to board (1)')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(screen.queryByText('Move to board (1)')).toBeNull();
    expect(document.title).toBe('Inbox · HamFlow');
  });

  it('should select items and show bulk actions', async () => {
    mockInboxGet.mockResolvedValue({
      data: [
        { id: 'i1', title: 'Inbox Item 1', source: 'command', createdAt: new Date().toISOString() }
      ],
      error: null
    });

    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<InboxPage />, { wrapper });

    await waitFor(() => screen.getByText('Inbox Item 1'));

    // Find checkbox (Radix Checkbox or standard?)
    // The code uses `Checkbox` component.
    // We can click the item itself since the row has onClick handler too.

    const _itemRow = screen.getByText('Inbox Item 1').closest('div');
    // Or better, click the text
    await user.click(screen.getByText('Inbox Item 1'));

    expect(screen.getByText('Move to board (1)')).toBeInTheDocument();
    expect(screen.getByText('Delete (1)')).toBeInTheDocument();
  });

  it('should keep the list and count only listed items after a background refresh', async () => {
    const user = userEvent.setup();
    mockInboxGet.mockResolvedValueOnce(listed('i1', 'i2'));
    render(<InboxPage />, { wrapper });
    await user.click((await screen.findAllByRole('checkbox'))[0]);
    await user.click(screen.getAllByRole('checkbox')[1]);
    expect(screen.getByRole('button', { name: 'Delete (2)' })).toBeInTheDocument();

    mockInboxGet.mockResolvedValueOnce(listed('i2'));
    await queryClient.invalidateQueries({ queryKey: ['inbox'] });
    expect(await screen.findByRole('button', { name: 'Delete (1)' })).toBeInTheDocument();

    mockInboxGet.mockResolvedValueOnce({ data: null, error: { status: 502 } });
    await queryClient.invalidateQueries({ queryKey: ['inbox'] });
    expect(mockInboxGet).toHaveBeenCalledTimes(3);
    expect(screen.getByText('Item i2')).toBeInTheDocument();
    expect(screen.queryByText('Could not load your inbox.')).toBeNull();
  });

  it('should drop the selection when the space changes', async () => {
    const user = userEvent.setup();
    mockInboxGet.mockResolvedValue({
      data: [
        { id: 'i1', title: 'Inbox Item 1', source: 'command', createdAt: new Date().toISOString() }
      ],
      error: null
    });
    const { rerender } = render(<InboxPage />, { wrapper });
    await user.click((await screen.findAllByRole('checkbox'))[0]);
    expect(screen.getByRole('button', { name: /Delete \(1\)/ })).toBeInTheDocument();

    vi.mocked(useSpace).mockReturnValue({ currentSpace: 'personal' } as ReturnType<
      typeof useSpace
    >);
    rerender(<InboxPage />);

    expect(screen.queryByRole('button', { name: /Delete \(1\)/ })).toBeNull();
    vi.mocked(useSpace).mockReturnValue({ currentSpace: 'work' } as ReturnType<typeof useSpace>);
  });

  it('should delete items', async () => {
    mockInboxGet.mockResolvedValue({
      data: [
        { id: 'i1', title: 'Inbox Item 1', source: 'command', createdAt: new Date().toISOString() }
      ],
      error: null
    });
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<InboxPage />, { wrapper });

    await waitFor(() => screen.getByText('Inbox Item 1'));
    await user.click(screen.getByText('Inbox Item 1')); // Select

    const deleteBtn = screen.getByText(/Delete \(1\)/i);
    await user.click(deleteBtn);

    // Confirm dialog mocked to return true
    await waitFor(() => {
      expect(mockDeletePost).toHaveBeenCalledWith({ itemIds: ['i1'] });
    });
  });

  it('should move items to board', async () => {
    mockInboxGet.mockResolvedValue({
      data: [
        { id: 'i1', title: 'Inbox Item 1', source: 'command', createdAt: new Date().toISOString() }
      ],
      error: null
    });
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<InboxPage />, { wrapper });

    await waitFor(() => screen.getByText('Inbox Item 1'));
    await user.click(screen.getByText('Inbox Item 1')); // Select

    const moveBtn = screen.getByText('Move to board (1)');
    await user.click(moveBtn);

    // Modal opens
    await waitFor(() => screen.getByRole('dialog', { name: 'Move to board' }));

    // Select Board/Column. Code pre-selects 'Todo'.
    expect(screen.getByText('Board 1')).toBeInTheDocument();

    // Click Move
    const confirmMove = screen.getByRole('button', { name: /Move Item/i });
    await user.click(confirmMove);

    await waitFor(() => {
      expect(mockConvertPost).toHaveBeenCalledWith({ itemId: 'i1', columnId: 'c1' });
      expect(mockNavigate).toHaveBeenCalledWith('/board/b1');
    });
  });

  it('should not ask for a new board when the boards failed to load', async () => {
    mockInboxGet.mockResolvedValue(listed('i1'));
    mockBoardsGet.mockResolvedValue({ data: null, error: { status: 500 } });
    render(<InboxPage />, { wrapper });

    await userEvent.click(await screen.findByRole('button', { name: 'Move to board' }));

    expect(mockToast).toHaveBeenCalledExactlyOnceWith('Your boards are not loaded yet. Try again', {
      type: 'error'
    });
  });
});
