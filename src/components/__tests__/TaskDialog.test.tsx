import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { TaskDialog } from '../Board/TaskDialog';
import { readTaskForm, type TaskFormValues } from '../Board/taskForm';
// oxlint-disable-next-line no-unassigned-import
import '@testing-library/jest-dom';
import type { Column, Task } from '../../shared/types/board';

// Mock dependencies
vi.mock('../../contexts/SpaceContext', () => ({
  useSpace: vi.fn(() => ({
    currentSpace: 'work'
  }))
}));

// Mock NotesSection to avoid complexity
vi.mock('../Notes/NotesSection', () => ({
  NotesSection: () => <button>Create Note</button>
}));

// Mock API client
const mockGetBoards = vi.fn();
vi.mock('../../api/client', () => ({
  api: {
    api: {
      boards: {
        get: (...args: unknown[]) => mockGetBoards(...args)
      }
    }
  }
}));

// Mock SimpleDatePicker
vi.mock('../ui/simple-date-picker', () => ({
  SimpleDatePicker: ({
    value,
    onChange,
    placeholder
  }: {
    value: string;
    onChange: (v: string) => void;
    placeholder?: string;
  }) => (
    <input
      role="textbox"
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}));

describe('TaskDialog', () => {
  const mockOnOpenChange = vi.fn();
  const mockOnSubmit = vi.fn();
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetBoards.mockResolvedValue({ data: [], error: null });
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } }
    });
  });

  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);

  it('should render in Create mode', async () => {
    render(
      <TaskDialog
        open={true}
        onOpenChange={mockOnOpenChange}
        onSubmit={mockOnSubmit}
        mode="create"
      />,
      { wrapper }
    );

    expect(screen.getByText('Create New Task')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter task title')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create Task/i })).toBeInTheDocument();
  });

  it('should handle complex form submission', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const handleSubmit = vi.fn((e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const formData = new FormData(e.currentTarget);
      expect(formData.get('title')).toBe('Complex Task');
      expect(formData.get('priority')).toBe('urgent');
      expect(formData.get('recurringPattern')).toBe('weekly');
      expect(formData.get('recurringEndDate')).toContain('2026-12-31');
    });

    render(
      <TaskDialog
        open={true}
        onOpenChange={mockOnOpenChange}
        onSubmit={handleSubmit}
        mode="create"
      />,
      { wrapper }
    );

    await user.type(screen.getByPlaceholderText('Enter task title'), 'Complex Task');

    // Priority - exact match
    await user.click(screen.getByLabelText(/^Urgent$/i));

    // Show advanced
    await user.click(screen.getByText(/Advanced Options/i));

    // Recurring
    const triggers = screen.getAllByRole('combobox');
    await user.click(triggers[0]);
    // Use exact name to avoid "Bi-weekly" matching "Weekly"
    const weeklyOption = await screen.findByRole('option', { name: /^Weekly$/i });
    await user.click(weeklyOption);

    // End date
    const dateInput = screen.getByPlaceholderText(/Leave empty for indefinite/i);
    fireEvent.change(dateInput, { target: { value: '2026-12-31' } });

    await user.click(screen.getByRole('button', { name: /Create Task/i }));
    expect(handleSubmit).toHaveBeenCalled();
  });

  it('should handle clearing due date', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const mockTask: Partial<Task> = {
      id: '1',
      title: 'Task',
      dueDate: '2026-01-01T10:00:00Z'
    };

    const handleSubmit = vi.fn((e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const formData = new FormData(e.currentTarget);
      expect(formData.get('dueDate')).toBe('');
    });

    render(
      <TaskDialog
        open={true}
        onOpenChange={mockOnOpenChange}
        onSubmit={handleSubmit}
        mode="edit"
        task={mockTask as Task}
      />,
      { wrapper }
    );

    const clearBtn = screen.getByLabelText(/Clear due date/i);
    await user.click(clearBtn);

    const saveBtn = screen.getByRole('button', { name: /Update Task/i });
    await user.click(saveBtn);
    expect(handleSubmit).toHaveBeenCalled();
  });

  it('should preserve existing date when only time is changed in edit mode', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const taskDueDate = '2030-05-20T12:30:00.000Z';
    let submittedDueDate: string | null = null;

    const handleSubmit = vi.fn((e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const formData = new FormData(e.currentTarget);
      submittedDueDate = formData.get('dueDate') as string;
    });

    render(
      <TaskDialog
        open={true}
        onOpenChange={mockOnOpenChange}
        onSubmit={handleSubmit}
        mode="edit"
        task={{ id: 'task-1', title: 'Task', dueDate: taskDueDate } as Task}
      />,
      { wrapper }
    );

    const timeInput = document.querySelector('input[type="time"]') as HTMLInputElement;
    expect(timeInput).toBeTruthy();
    fireEvent.change(timeInput, { target: { value: '13:45' } });

    await user.click(screen.getByRole('button', { name: /Update Task/i }));
    expect(handleSubmit).toHaveBeenCalled();
    expect(submittedDueDate).not.toBeNull();
    expect(submittedDueDate!.startsWith('2030-05-20')).toBe(true);
  });

  it('should handle subtasks addition and removal', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(
      <TaskDialog
        open={true}
        onOpenChange={mockOnOpenChange}
        onSubmit={mockOnSubmit}
        mode="create"
      />,
      { wrapper }
    );

    await user.click(screen.getByText(/Advanced Options/i));

    const subInput = screen.getByPlaceholderText('Add subtask...');
    await user.type(subInput, 'My Subtask');

    const subtasksBox = screen.getByText('Subtasks').closest('div');
    const plusBtn = within(subtasksBox as HTMLElement).getByRole('button');
    await user.click(plusBtn);

    expect(await screen.findByText('My Subtask')).toBeInTheDocument();

    // Toggle subtask - find by checkbox near text
    const checkboxes = screen.getAllByRole('checkbox');
    await user.click(checkboxes[checkboxes.length - 1]);

    // Remove subtask
    const removeBtn = screen.getByLabelText('Remove subtask');
    await user.click(removeBtn);

    expect(screen.queryByText('My Subtask')).not.toBeInTheDocument();
  });

  describe('saved values', () => {
    const boards = [
      {
        id: 'b1',
        name: 'Home',
        columns: [
          { id: 'c1', name: 'To Do' },
          { id: 'c2', name: 'Done' }
        ]
      },
      { id: 'b2', name: 'Trips', columns: [{ id: 'c3', name: 'Ideas' }] }
    ];
    const plainTask = { id: 't1', title: 'Task', columnId: 'c1' } as Task;
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    let saved: TaskFormValues | undefined;

    const openDialog = (props: Partial<React.ComponentProps<typeof TaskDialog>>) =>
      render(
        <TaskDialog
          open={true}
          onOpenChange={mockOnOpenChange}
          onSubmit={(e) => {
            e.preventDefault();
            saved = readTaskForm(e.currentTarget);
          }}
          mode="edit"
          {...props}
        />,
        { wrapper }
      );

    const pickFirst = async (name: string) => {
      await user.click(screen.getAllByRole('combobox')[0]);
      await user.click(await screen.findByRole('option', { name }));
    };
    const save = () => user.click(screen.getByRole('button', { name: /Update Task/i }));

    beforeEach(() => {
      saved = undefined;
      mockGetBoards.mockResolvedValue({ data: boards, error: null });
    });

    it('should keep the chosen board and use its first column', async () => {
      openDialog({ task: { ...plainTask, columnId: 'c2' } });
      await screen.findByText('Board');
      await pickFirst('Trips');
      await user.click(screen.getByText(/Advanced Options/i));
      await save();

      expect(saved?.columnId).toBe('c3');
    });

    it('should keep the chosen column after another field changes', async () => {
      openDialog({ task: plainTask, columns: boards[0].columns as Column[] });
      await pickFirst('Done');
      await user.click(screen.getByRole('button', { name: 'Tomorrow 9 AM' }));
      await save();

      expect(saved?.columnId).toBe('c2');
      expect(saved?.dueDate).toBeTruthy();
    });

    it('should keep the first default when the boards are sorted again', async () => {
      const trips = { ...boards[1], columns: [{ id: 'c4', name: 'Done' }, ...boards[1].columns] };
      mockGetBoards.mockResolvedValueOnce({ data: [trips, boards[0]], error: null });
      openDialog({ mode: 'create' });
      await screen.findByText('Board');

      await queryClient.invalidateQueries();
      expect(mockGetBoards).toHaveBeenCalledTimes(2);
      await user.type(screen.getByPlaceholderText('Enter task title'), 'Pack');
      await user.click(screen.getByRole('button', { name: /Create Task/i }));

      expect(saved?.columnId).toBe('c3');
    });

    it('should name every field and choice', async () => {
      openDialog({ task: { ...plainTask, recurringPattern: 'weekly', subtasks: [] } });

      for (const name of ['Board', 'Column', 'Recurring']) {
        // oxlint-disable-next-line no-await-in-loop
        expect(await screen.findByRole('combobox', { name })).toBeInTheDocument();
      }
      for (const name of ['Title', 'Description', 'Link', 'Date', 'Time', 'Labels', 'Subtasks']) {
        expect(screen.getByLabelText(name, { selector: 'input, textarea' })).toBeInTheDocument();
      }
      expect(screen.getByRole('radiogroup', { name: 'Priority' })).toBeInTheDocument();
      expect(screen.getByRole('checkbox', { name: 'Remind 1hr before' })).toBeInTheDocument();
    });

    it('should tick a subtask by its text', async () => {
      const subtask = { id: 's1', taskId: 't1', title: 'Pack', completed: false, order: 0 };
      openDialog({ task: { ...plainTask, subtasks: [subtask] } });

      await user.click(screen.getByText('Pack'));
      await save();

      expect(saved?.subtasks).toEqual([{ id: 's1', title: 'Pack', completed: true }]);
    });

    it('should open its lists outside the dialog, which would cut them off', async () => {
      openDialog({ task: plainTask });
      await user.click(await screen.findByRole('combobox', { name: 'Board' }));

      const option = await screen.findByRole('option', { name: 'Trips' });
      expect(screen.getByRole('dialog')).not.toContainElement(option);
    });

    it('should say that the boards failed to load and try again', async () => {
      mockGetBoards.mockResolvedValueOnce({ data: null, error: { status: 500 } });
      openDialog({ task: plainTask });

      expect(await screen.findByText('Could not load your boards.')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Try again' }));

      expect(await screen.findByRole('combobox', { name: 'Board' })).toBeInTheDocument();
      expect(saved).toBeUndefined();
    });

    it('should not send subtasks that were never loaded', async () => {
      openDialog({ task: plainTask });
      await save();

      expect(saved).toBeDefined();
      expect(saved?.subtasks).toBeUndefined();
    });

    it('should not add a priority to a task that has none', async () => {
      openDialog({ task: plainTask });
      await save();

      expect(saved).toBeDefined();
      expect(saved?.priority).toBeNull();
    });

    it('should not save the task when a note button is used', async () => {
      openDialog({ task: plainTask });
      await user.click(screen.getByRole('button', { name: 'Create Note' }));

      expect(saved).toBeUndefined();
    });
  });
});
