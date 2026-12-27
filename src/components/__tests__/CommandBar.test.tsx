import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { CommandBar } from '../CommandBar/CommandBar';
// oxlint-disable-next-line no-unassigned-import
import '@testing-library/jest-dom';

// Mock navigation
const mockNavigate = vi.fn();
vi.mock('vike/client/router', () => ({
  navigate: (...args: unknown[]) => mockNavigate(...args)
}));

// Mock SpeechRecognition
const mockSpeechStart = vi.fn();
const mockSpeechStop = vi.fn();
const speech: { current?: MockSpeechRecognition } = {};
class MockSpeechRecognition {
  start = () => {
    speech.current = this;
    mockSpeechStart();
    this.onstart?.();
  };
  stop = () => {
    mockSpeechStop();
    this.onend?.();
  };
  abort = vi.fn();
  lang = '';
  interimResults = false;
  maxAlternatives = 1;
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  onstart: (() => void) | null = null;
}
// @ts-ignore
window.SpeechRecognition = MockSpeechRecognition;
// @ts-ignore
window.webkitSpeechRecognition = MockSpeechRecognition;

// Mock the SpaceContext
vi.mock('../../contexts/SpaceContext', () => ({
  useSpace: vi.fn(() => ({
    currentSpace: 'work',
    setCurrentSpace: vi.fn()
  }))
}));

// Mock the ToasterContext
const mockToast = vi.fn();
vi.mock('../../contexts/ToasterContext', () => ({
  useToaster: () => ({
    toast: mockToast
  })
}));

// Mock API client
const mockPost = vi.fn();
const mockExecutePost = vi.fn();
const mockGetBoards = vi.fn();
const mockGetTasks = vi.fn();
vi.mock('../../api/client', () => ({
  api: {
    api: {
      command: {
        post: (...args: unknown[]) => mockPost(...args),
        execute: {
          post: (...args: unknown[]) => mockExecutePost(...args)
        }
      },
      boards: {
        get: (...args: unknown[]) => mockGetBoards(...args)
      },
      tasks: {
        get: (...args: unknown[]) => mockGetTasks(...args)
      }
    }
  }
}));

describe('CommandBar', () => {
  const mockOnOpenChange = vi.fn();
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    mockPost.mockReset();
    mockExecutePost.mockReset();
    mockGetBoards.mockReset();
    mockGetTasks.mockReset();
    mockGetTasks.mockResolvedValue({ data: [], error: null });
    mockNavigate.mockReset();
    mockToast.mockReset();
    mockSpeechStart.mockReset();
    mockSpeechStop.mockReset();
    localStorage.clear();

    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
    });
  });

  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);

  it('should render the command input', () => {
    // pointerEventsCheck: 0 to avoid Dialog blocking issues in JSDOM
    render(<CommandBar open={true} onOpenChange={mockOnOpenChange} />, { wrapper });
    expect(screen.getByPlaceholderText(/Type a command or click the mic/i)).toBeTruthy();
  });

  it('should handle text input', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<CommandBar open={true} onOpenChange={mockOnOpenChange} />, { wrapper });
    const input = screen.getByPlaceholderText(/Type a command or click the mic/i);
    await user.type(input, 'Add task Buy groceries');
    expect(input).toHaveValue('Add task Buy groceries');
  });

  it('should submit command on Enter key', async () => {
    const mockResponse = {
      action: 'task_created',
      data: { title: 'Buy groceries' },
      description: 'Task will be added to inbox'
    };
    mockPost.mockResolvedValue({ data: mockResponse, error: null });

    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<CommandBar open={true} onOpenChange={mockOnOpenChange} />, { wrapper });
    const input = screen.getByPlaceholderText(/Type a command or click the mic/i);

    await user.type(input, 'Add task Buy groceries');
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith(
        expect.objectContaining({
          command: 'Add task Buy groceries',
          space: 'work'
        })
      );
    });
  });

  it('should read a spoken task at once and stay on the agenda after saving it', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    mockPost.mockResolvedValue({
      data: { action: 'create_task', data: { title: 'Charge the camera', boardId: 'b1' } },
      error: null
    });
    mockExecutePost.mockResolvedValue({ data: { boardId: 'b1' }, error: null });
    mockGetBoards.mockResolvedValue({
      data: [{ id: 'b1', name: 'Home', columns: [] }],
      error: null
    });
    render(<CommandBar open={true} onOpenChange={mockOnOpenChange} />, { wrapper });

    await user.click(screen.getByLabelText('Voice input'));
    act(() => speech.current!.onresult?.({ results: [[{ transcript: 'charge the camera' }]] }));
    act(() => speech.current!.onend?.());
    await user.click(await screen.findByRole('button', { name: 'Confirm' }));

    expect(mockPost).toHaveBeenCalledWith(
      expect.objectContaining({ command: 'charge the camera' })
    );
    await waitFor(() => expect(mockOnOpenChange).toHaveBeenCalledWith(false));
    expect(mockNavigate).not.toHaveBeenCalled();

    const { action } = mockToast.mock.calls.at(-1)![1];
    expect(action.label).toBe('Open board');
    action.onClick();
    expect(mockNavigate).toHaveBeenCalledWith('/board/b1');
  });

  it('should stay on the agenda opened from a calendar link and offer the inbox', async () => {
    window.history.replaceState({}, '', '/agenda?date=2026-12-28');
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    mockPost.mockResolvedValue({
      data: { action: 'create_task', data: { title: 'Charge the camera' } },
      error: null
    });
    mockExecutePost.mockResolvedValue({ data: {}, error: null });
    mockGetBoards.mockResolvedValue({ data: [], error: null });
    render(<CommandBar open={true} onOpenChange={mockOnOpenChange} />, { wrapper });

    await user.type(screen.getByLabelText('Command'), 'charge the camera{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Confirm' }));

    await waitFor(() => expect(mockToast).toHaveBeenCalled());
    expect(mockNavigate).not.toHaveBeenCalled();
    mockToast.mock.calls.at(-1)![1].action.onClick();
    expect(mockNavigate).toHaveBeenCalledWith('/inbox');
    window.history.replaceState({}, '', '/');
  });

  it('should handle voice input flow', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<CommandBar open={true} onOpenChange={mockOnOpenChange} />, { wrapper });

    const micBtn = screen.getByLabelText('Voice input');
    await user.click(micBtn);
    expect(mockSpeechStart).toHaveBeenCalled();

    await user.click(await screen.findByLabelText('Stop voice input'));
    expect(mockSpeechStop).toHaveBeenCalled();
    expect(await screen.findByLabelText('Voice input')).toBeEnabled();
  });

  it('should show suggestion and allow confirmation', async () => {
    window.history.replaceState({}, '', '/boards');
    const mockSuggestion = {
      action: 'create_task',
      data: { title: 'New Task' },
      description: 'Confirm creation'
    };
    mockPost.mockResolvedValue({ data: mockSuggestion, error: null });
    mockExecutePost.mockResolvedValue({ data: { id: 't1' }, error: null });

    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<CommandBar open={true} onOpenChange={mockOnOpenChange} />, { wrapper });

    const input = screen.getByPlaceholderText(/Type a command or click the mic/i);
    await user.type(input, 'Create task');
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(screen.getByText('Confirm')).toBeInTheDocument();
      expect(screen.getByText('New Task')).toBeInTheDocument();
    });

    // Confirm
    await user.click(screen.getByText('Confirm'));

    await waitFor(() => {
      expect(mockExecutePost).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'create_task',
          data: expect.objectContaining({ title: 'New Task' })
        })
      );
      expect(mockToast).toHaveBeenCalledWith(expect.stringMatching(/added/i), expect.anything());
      expect(mockNavigate).toHaveBeenCalled();
    });
    window.history.replaceState({}, '', '/');
  });

  it('should handle history navigation', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    localStorage.setItem('commandHistory', JSON.stringify(['older', 'newer']));

    render(<CommandBar open={true} onOpenChange={mockOnOpenChange} />, { wrapper });
    const input = screen.getByPlaceholderText(/Type a command or click the mic/i);

    // Up arrow -> newer (index 0 of reversed? logic: 0 is first in array)
    // The code uses `commandHistory[newIndex]`.
    // If `commandHistory` is ['older', 'newer']?
    // Actually code sets `newHistory` as `[newest, ...old]`.
    // So index 0 is newest.

    await user.type(input, '{ArrowUp}');
    expect(input).toHaveValue('older'); // wait, if array is ['older', 'newer'], index 0 is 'older'.
    // Usually history is stored [newest, ..., oldest].

    await user.type(input, '{ArrowDown}'); // Index goes back to -1
    expect(input).toHaveValue('');
  });

  it('should handle send to inbox flow', async () => {
    const mockSuggestion = {
      action: 'create_task', // Suggestion is create_task, but we opt to "Send to Inbox"
      data: { title: 'Inbox Task' },
      description: 'Confirm'
    };
    mockPost.mockResolvedValue({ data: mockSuggestion, error: null });
    mockExecutePost.mockResolvedValue({ data: { id: 'i1' }, error: null });

    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<CommandBar open={true} onOpenChange={mockOnOpenChange} />, { wrapper });

    const input = screen.getByPlaceholderText(/Type a command or click the mic/i);
    await user.type(input, 'Plan stuff');
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(screen.getByText('Send to Inbox')).toBeInTheDocument();
    });

    await user.click(screen.getByText('Send to Inbox'));

    await waitFor(() => {
      expect(mockExecutePost).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'create_inbox_item',
          data: expect.objectContaining({ title: 'Inbox Task' })
        })
      );
    });
  });

  it('should find open tasks while typing', async () => {
    mockGetTasks.mockResolvedValue({
      data: [
        {
          id: 't0',
          title: 'Find a dentist',
          boardId: 'b9',
          boardName: 'Home',
          columnName: 'Done',
          completed: true
        },
        {
          id: 't1',
          title: 'Call the dentist',
          boardId: 'b9',
          boardName: 'Home',
          columnName: 'In Progress',
          completed: false
        }
      ],
      error: null
    });
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<CommandBar open={true} onOpenChange={mockOnOpenChange} />, { wrapper });

    await user.type(screen.getByPlaceholderText(/Type a command or click the mic/i), 'dentist');
    await screen.findByText('Call the dentist');
    expect(screen.getAllByText(/dentist$/).map((hit) => hit.textContent)).toEqual([
      'Call the dentist',
      'Find a dentist'
    ]);
    await user.click(screen.getByText('Call the dentist'));

    expect(mockGetTasks).toHaveBeenLastCalledWith({ query: { search: 'dentist' } });
    expect(mockNavigate).toHaveBeenCalledWith('/board/b9?task=t1');
    expect(mockPost).not.toHaveBeenCalled();
  });

  describe('refining and confirming', () => {
    beforeEach(() => window.history.replaceState({}, '', '/boards'));
    afterEach(() => window.history.replaceState({}, '', '/'));

    const boards = [
      {
        id: 'b1',
        name: 'Engineering',
        columnOrder: ['todo', 'done'],
        columns: [
          { id: 'done', name: 'Done' },
          { id: 'todo', name: 'To Do' }
        ]
      }
    ];
    const suggestion = {
      action: 'create_task',
      data: { title: 'Buy milk', boardId: 'b1', columnId: 'todo', directToBoard: true },
      description: 'Task "Buy milk" will be added to Engineering → To Do'
    };

    const Harness = () => {
      const [open, setOpen] = React.useState(true);
      return (
        <>
          <button type="button" onClick={() => setOpen(!open)}>
            Toggle
          </button>
          <CommandBar open={open} onOpenChange={setOpen} />
        </>
      );
    };

    const start = async (response: unknown = suggestion) => {
      mockGetBoards.mockResolvedValue({ data: boards, error: null });
      mockPost.mockResolvedValueOnce({ data: response, error: null });
      const user = userEvent.setup({ pointerEventsCheck: 0 });
      render(<Harness />, { wrapper });
      await user.type(
        screen.getByPlaceholderText(/Type a command or click the mic/i),
        'buy milk{Enter}'
      );
      return user;
    };

    it('should send a follow-up as typed, with the pending result as context', async () => {
      const user = await start();
      mockPost.mockResolvedValueOnce({ data: suggestion, error: null });

      await user.type(await screen.findByPlaceholderText(/follow-up/i), 'high priority{Enter}');

      await waitFor(() =>
        expect(mockPost).toHaveBeenLastCalledWith({
          command: 'high priority',
          space: 'work',
          conversationHistory: [
            {
              command: 'buy milk',
              response: { action: 'create_task', data: suggestion.data }
            }
          ]
        })
      );
    });

    it('should keep the result when a follow-up is not understood', async () => {
      const user = await start();
      mockPost.mockResolvedValueOnce({
        data: { ...suggestion, understood: false },
        error: null
      });

      await user.type(await screen.findByPlaceholderText(/follow-up/i), 'hmm{Enter}');

      await waitFor(() =>
        expect(mockToast).toHaveBeenCalledWith(
          expect.stringMatching(/not understood/i),
          expect.anything()
        )
      );
      expect(screen.getByText('Buy milk')).toBeInTheDocument();
      expect(screen.getByPlaceholderText(/follow-up/i)).toHaveValue('hmm');
    });

    it('should accept with the keyboard once and report the board', async () => {
      await start();
      mockExecutePost.mockResolvedValue({ data: { success: true, boardId: 'b1' }, error: null });

      const input = await screen.findByPlaceholderText(/follow-up/i);
      await waitFor(() => expect(input).toHaveFocus());
      fireEvent.keyDown(input, { key: 'Enter' });
      fireEvent.keyDown(input, { key: 'Enter' });

      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/board/b1'));
      expect(mockExecutePost).toHaveBeenCalledTimes(1);
      expect(mockToast).toHaveBeenCalledWith('Task added to Engineering', { type: 'success' });
    });

    it('should open the inbox after adding a task without a board', async () => {
      const user = await start({ action: 'create_task', data: { title: 'Buy milk' } });
      mockExecutePost.mockResolvedValue({ data: { success: true }, error: null });

      await user.click(await screen.findByText('Confirm'));

      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/inbox'));
    });

    it('should show why a command could not run', async () => {
      const user = await start({ action: 'complete_task', data: { taskId: 't1', title: 'Milk' } });
      mockExecutePost.mockResolvedValue({
        data: null,
        error: { value: { error: 'Engineering has no Done column' } }
      });

      await user.click(await screen.findByText('Confirm'));

      await waitFor(() =>
        expect(mockToast).toHaveBeenCalledWith('Engineering has no Done column', { type: 'error' })
      );
    });

    it('should open a task list without asking to confirm', async () => {
      await start({ action: 'list_tasks', data: { path: '/tasks' } });

      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/tasks'));
      expect(mockExecutePost).not.toHaveBeenCalled();
    });

    it('should drop an answer that arrives after the bar was closed', async () => {
      mockGetBoards.mockResolvedValue({ data: boards, error: null });
      mockPost.mockImplementation(
        () =>
          new Promise((resolve) => {
            setTimeout(() => resolve({ data: suggestion, error: null }), 1000);
          })
      );
      render(<Harness />, { wrapper });
      const input = screen.getByPlaceholderText(/Type a command or click the mic/i);
      fireEvent.change(input, { target: { value: 'buy milk' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      fireEvent.click(screen.getByText('Toggle'));
      await new Promise((resolve) => setTimeout(resolve, 1200));
      fireEvent.click(screen.getByText('Toggle'));

      expect(
        await screen.findByPlaceholderText(/Type a command or click the mic/i)
      ).toBeInTheDocument();
      expect(screen.queryByText('Buy milk')).toBeNull();
    });
  });

  it('should say that the boards of a new task failed to load', async () => {
    mockGetBoards.mockResolvedValue({ data: null, error: { status: 500 } });
    mockPost.mockResolvedValue({
      data: { action: 'create_task', data: { title: 'Milk' } },
      error: null
    });
    render(<CommandBar open={true} onOpenChange={mockOnOpenChange} />, { wrapper });

    const input = screen.getByRole('textbox', { name: 'Command' });
    fireEvent.change(input, { target: { value: 'milk' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(await screen.findByText('Could not load your boards.')).toBeInTheDocument();
  });
});
