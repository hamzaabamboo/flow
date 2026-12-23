import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { QuickAddDialog } from '../QuickAdd/QuickAddDialog';
// oxlint-disable-next-line no-unassigned-import
import '@testing-library/jest-dom';
import { useToaster } from '../../contexts/ToasterContext';
import { asMock } from '../../test/mocks/api';
import type { Task } from '../../shared/types';

// Mocks
vi.mock('../../contexts/SpaceContext', () => ({
  useSpace: vi.fn(() => ({
    currentSpace: 'work'
  }))
}));

vi.mock('../../contexts/ToasterContext', () => ({
  useToaster: vi.fn()
}));

// Mirrors the field names and encodings the real TaskDialog submits
vi.mock('../Board/TaskDialog', () => ({
  TaskDialog: ({
    open,
    onSubmit,
    task
  }: {
    open: boolean;
    onSubmit: React.FormEventHandler;
    task: Task;
  }) =>
    open ? (
      <div data-testid="task-dialog" data-title={task.title} data-due={task.dueDate}>
        <form onSubmit={onSubmit}>
          <input type="hidden" name="title" defaultValue={task.title} />
          <input type="hidden" name="description" defaultValue={task.description ?? ''} />
          <input type="hidden" name="link" defaultValue={task.link ?? ''} />
          <input type="hidden" name="columnId" defaultValue={task.columnId} />
          <input type="hidden" name="priority" defaultValue={task.priority} />
          <input type="hidden" name="dueDate" defaultValue={task.dueDate ?? ''} />
          <input type="hidden" name="labels" defaultValue={JSON.stringify(task.labels ?? [])} />
          <input type="hidden" name="subtasks" defaultValue="[]" />
          <input type="hidden" name="recurringPattern" defaultValue="" />
          <input type="hidden" name="recurringEndDate" defaultValue="" />
          <input type="hidden" name="reminderMinutesBefore" defaultValue="60" />
          <button type="submit">Submit Task</button>
        </form>
      </div>
    ) : null
}));

// Mock API client for tasks
const mockPost = vi.fn();
const mockTaskPost = vi.fn();
vi.mock('../../api/client', () => ({
  api: {
    api: {
      command: {
        post: (...args: unknown[]) => mockPost(...args)
      },
      tasks: {
        post: (...args: unknown[]) => mockTaskPost(...args)
      }
    }
  }
}));

const createDeferred = () => {
  let settle: (value: unknown) => void;
  const promise = new Promise((resolve) => {
    settle = resolve;
  });
  return { promise, resolve: (value: unknown) => settle(value) };
};

describe('QuickAddDialog', () => {
  const mockOnOpenChange = vi.fn();
  const mockToast = vi.fn();
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    mockPost.mockReset();
    mockTaskPost.mockReset();
    queryClient = new QueryClient();

    // Inject mock toast
    asMock(useToaster).mockReturnValue({
      toast: mockToast
    });
  });

  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);

  const Harness = () => {
    const [open, setOpen] = React.useState(true);
    return (
      <>
        <button type="button" onClick={() => setOpen(false)}>
          Close from outside
        </button>
        <QuickAddDialog open={open} onOpenChange={setOpen} />
      </>
    );
  };

  it('should render input when open', () => {
    render(<QuickAddDialog open={true} onOpenChange={mockOnOpenChange} />, { wrapper });
    expect(screen.getByPlaceholderText(/Type something quick/i)).toBeTruthy();
  });

  it('should not render when closed', () => {
    render(<QuickAddDialog open={false} onOpenChange={mockOnOpenChange} />, { wrapper });
    expect(screen.queryByPlaceholderText(/Type something quick/i)).toBeNull();
  });

  describe('Parsing Logic', () => {
    it('should parse successfully and open TaskDialog', async () => {
      const mockParseResult = {
        action: 'create_task',
        data: { title: 'Parsed Task', priority: 'high' }
      };
      mockPost.mockResolvedValue({ data: mockParseResult, error: null });

      const user = userEvent.setup({ pointerEventsCheck: 0 });
      render(<QuickAddDialog open={true} onOpenChange={mockOnOpenChange} />, { wrapper });

      const input = screen.getByPlaceholderText(/Type something quick/i);
      await user.type(input, 'Buy milk');
      await user.click(screen.getByText(/Open Task Dialog/i));

      await waitFor(() => {
        expect(mockPost).toHaveBeenCalledWith(
          expect.objectContaining({
            command: expect.stringContaining('Buy milk')
          })
        );
      });

      await waitFor(() => {
        expect(screen.getByTestId('task-dialog')).toBeTruthy();
      });
    });

    it('should handle API errors by using raw input', async () => {
      mockPost.mockResolvedValue({ data: null, error: { message: 'Fail' } });

      const user = userEvent.setup({ pointerEventsCheck: 0 });
      render(<QuickAddDialog open={true} onOpenChange={mockOnOpenChange} />, { wrapper });

      await user.type(screen.getByPlaceholderText(/Type something quick/i), 'Raw Task');
      await user.click(screen.getByText(/Open Task Dialog/i));

      await waitFor(() => {
        expect(mockToast).toHaveBeenCalledWith(
          expect.stringContaining('Failed to parse'),
          expect.anything()
        );
        expect(screen.getByTestId('task-dialog')).toHaveAttribute('data-title', 'Raw Task');
      });
    });

    it('should handle unmanaged actions by using parsing fallback', async () => {
      // API returns something valid but unknown action
      mockPost.mockResolvedValue({
        data: { action: 'unknown_action', data: {} },
        error: null
      });

      const user = userEvent.setup({ pointerEventsCheck: 0 });
      render(<QuickAddDialog open={true} onOpenChange={mockOnOpenChange} />, { wrapper });

      await user.type(screen.getByPlaceholderText(/Type something quick/i), 'Fallback Task');
      await user.click(screen.getByText(/Open Task Dialog/i));

      await waitFor(() => {
        expect(screen.getByTestId('task-dialog')).toHaveAttribute('data-title', 'Fallback Task');
      });
    });
  });

  describe('With a parent that closes the dialog', () => {
    it('should still open the task dialog with the parsed task', async () => {
      mockPost.mockResolvedValue({
        data: { action: 'create_task', data: { title: 'Buy milk' } },
        error: null
      });
      const user = userEvent.setup({ pointerEventsCheck: 0 });
      render(<Harness />, { wrapper });

      await user.type(screen.getByPlaceholderText(/Type something quick/i), 'buy milk{Enter}');

      await waitFor(() =>
        expect(screen.getByTestId('task-dialog')).toHaveAttribute('data-title', 'Buy milk')
      );
      expect(screen.queryByPlaceholderText(/Type something quick/i)).toBeNull();
    });

    it('should use the typed text when the parser falls back to the inbox', async () => {
      mockPost.mockResolvedValue({
        data: { action: 'create_inbox_item', data: { title: 'Add task: buy milk' } },
        error: null
      });
      const user = userEvent.setup({ pointerEventsCheck: 0 });
      render(<Harness />, { wrapper });

      await user.type(screen.getByPlaceholderText(/Type something quick/i), 'buy milk{Enter}');

      await waitFor(() =>
        expect(screen.getByTestId('task-dialog')).toHaveAttribute('data-title', 'buy milk')
      );
    });

    it('should not open the task dialog after a cancelled parse', async () => {
      const parse = createDeferred();
      mockPost.mockReturnValue(parse.promise);
      const user = userEvent.setup({ pointerEventsCheck: 0 });
      render(<Harness />, { wrapper });

      await user.type(screen.getByPlaceholderText(/Type something quick/i), 'buy milk{Enter}');
      await user.click(screen.getByText('Close from outside'));
      parse.resolve({ data: { action: 'create_task', data: { title: 'Buy milk' } }, error: null });
      await new Promise((resolve) => setTimeout(resolve, 200));

      expect(screen.queryByTestId('task-dialog')).toBeNull();
    });

    it('should save every field the task dialog submits', async () => {
      mockPost.mockResolvedValue({
        data: {
          action: 'create_task',
          data: {
            title: 'Check docs',
            deadline: '2026-12-28T15:00:00+09:00',
            labels: ['docs', 'review'],
            link: 'https://example.com',
            columnId: 'col-1'
          }
        },
        error: null
      });
      mockTaskPost.mockResolvedValue({ data: { id: 't1' }, error: null });
      const user = userEvent.setup({ pointerEventsCheck: 0 });
      render(<Harness />, { wrapper });

      await user.type(
        screen.getByPlaceholderText(/Type something quick/i),
        'check docs https://example.com{Enter}'
      );
      await user.click(await screen.findByText('Submit Task'));

      await waitFor(() =>
        expect(mockTaskPost).toHaveBeenCalledWith({
          title: 'Check docs',
          description: '',
          dueDate: '2026-12-28T15:00:00+09:00',
          priority: 'medium',
          labels: ['docs', 'review'],
          subtasks: [],
          columnId: 'col-1',
          space: 'work',
          reminderMinutesBefore: 60,
          recurringPattern: null,
          recurringEndDate: null,
          link: 'https://example.com'
        })
      );
    });
  });

  describe('Task Submission', () => {
    it('should submit task via TaskDialog', async () => {
      // Setup: get to TaskDialog state first
      mockPost.mockResolvedValue({
        data: { action: 'create_task', data: { title: 'Submitted Task' } },
        error: null
      });
      mockTaskPost.mockResolvedValue({ data: { id: 't1' }, error: null });

      const user = userEvent.setup({ pointerEventsCheck: 0 });
      render(<QuickAddDialog open={true} onOpenChange={mockOnOpenChange} />, { wrapper });

      // Trigger parsing
      await user.type(screen.getByPlaceholderText(/Type something quick/i), 'Submitted Task');
      await user.click(screen.getByText(/Open Task Dialog/i));

      await waitFor(() => expect(screen.getByTestId('task-dialog')).toBeTruthy());

      // Click mocked submit
      await user.click(screen.getByText('Submit Task'));

      await waitFor(() => {
        expect(mockTaskPost).toHaveBeenCalledWith(
          expect.objectContaining({
            title: 'Submitted Task',
            priority: 'medium',
            labels: []
          })
        );
        expect(mockToast).toHaveBeenCalledWith(
          expect.stringMatching(/success/i),
          expect.anything()
        );
      });
    });

    it('should handle submission errors', async () => {
      // Setup: get to TaskDialog state
      mockPost.mockResolvedValue({
        data: { action: 'create_task', data: { title: 'Failed Task' } },
        error: null
      });
      mockTaskPost.mockResolvedValue({ data: null, error: 'Create Failed' }); // Error

      const user = userEvent.setup({ pointerEventsCheck: 0 });
      render(<QuickAddDialog open={true} onOpenChange={mockOnOpenChange} />, { wrapper });

      await user.type(screen.getByPlaceholderText(/Type something quick/i), 'Failed Task');
      await user.click(screen.getByText(/Open Task Dialog/i));
      await waitFor(() => expect(screen.getByTestId('task-dialog')).toBeTruthy());

      await user.click(screen.getByText('Submit Task'));

      await waitFor(() => {
        expect(mockToast).toHaveBeenCalledWith(expect.stringMatching(/failed/i), expect.anything());
      });
    });
  });

  it('should handle enter key to submit', async () => {
    const mockParseResult = { action: 'create_task', data: { title: 'Keyboard Task' } };
    mockPost.mockResolvedValue({
      data: mockParseResult,
      error: null
    });

    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<QuickAddDialog open={true} onOpenChange={mockOnOpenChange} />, { wrapper });

    const input = screen.getByPlaceholderText(/Type something quick/i);
    await user.type(input, 'Keyboard Task');
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalled();
    });
  });
});
