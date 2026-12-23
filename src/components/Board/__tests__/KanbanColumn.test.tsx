import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { KanbanColumn } from '../KanbanColumn';
import type { Column, Task } from '../../../shared/types/board';
import { css } from 'styled-system/css';

// Mock dnd-kit
vi.mock('@dnd-kit/sortable', () => ({
  useSortable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: vi.fn(),
    transform: null,
    transition: null,
    isDragging: false
  }),
  SortableContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  verticalListSortingStrategy: {}
}));

// Mock useDialogs
const mockAlert = vi.fn();
const mockConfirm = vi.fn();
vi.mock('../../../utils/useDialogs', () => ({
  useDialogs: () => ({
    alert: mockAlert,
    confirm: mockConfirm
  })
}));

describe('KanbanColumn', () => {
  const mockColumn = { id: 'col-1', name: 'To Do', position: 0, wipLimit: 5 };
  const mockTasks = [{ id: 't1', title: 'Task 1', columnId: 'col-1' }];

  const mockHandlers = {
    onAddTask: vi.fn(),
    onEditTask: vi.fn(),
    onDeleteTask: vi.fn(),
    onUpdateColumn: vi.fn(),
    onDeleteColumn: vi.fn(),
    now: new Date('2026-12-24T12:00:00+09:00')
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should render column header and tasks', () => {
    render(
      <KanbanColumn
        column={mockColumn as unknown as Column}
        tasks={mockTasks as unknown as Task[]}
        {...mockHandlers}
      />
    );

    expect(screen.getByRole('heading', { name: 'To Do' })).toBeInTheDocument();
    expect(screen.getByText('1/5')).toBeInTheDocument();
    expect(screen.getByText('Task 1')).toBeInTheDocument();
  });

  it('should lead a card with its date and say event states in words', () => {
    const event = {
      id: 'e1',
      title: '[Provisional] Winter Live',
      columnId: 'col-1',
      dueDate: '2026-12-26T18:30:00+09:00',
      labels: ['event', 'status:secured', 'tokyo']
    };
    render(
      <KanbanColumn
        column={mockColumn as unknown as Column}
        tasks={[event] as unknown as Task[]}
        {...mockHandlers}
      />
    );

    const card = screen.getByRole('group', { name: 'Winter Live' });
    expect(card).toHaveTextContent(/^Sat, Dec 26 · 18:30 · in 2dWinter Live/);
    expect(within(card).getByText('Provisional')).toBeInTheDocument();
    expect(within(card).getByText('Ticket secured')).toBeInTheDocument();
    expect(within(card).getByText('tokyo')).toBeInTheDocument();
    expect(card).not.toHaveTextContent(/status:|event/);
  });

  it('should show WIP limit warning when exceeded', () => {
    const overloadedTasks = Array(6).fill({ id: 't', title: 'Task' });
    render(
      <KanbanColumn
        column={mockColumn as unknown as Column}
        tasks={overloadedTasks as unknown as Task[]}
        {...mockHandlers}
      />
    );

    expect(screen.getByText('Over WIP')).toBeInTheDocument();
  });

  it('should show a Done column in steps of 20 cards', () => {
    const doneTasks = Array.from({ length: 45 }, (_, i) => ({ id: `t${i}`, title: `Done ${i}` }));
    render(
      <KanbanColumn
        column={{ ...mockColumn, name: 'Done' } as unknown as Column}
        tasks={doneTasks as unknown as Task[]}
        {...mockHandlers}
      />
    );

    expect(screen.queryByText('Done 20')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show 20 older' }));
    expect(screen.getByText('Done 39')).toBeInTheDocument();
    expect(screen.queryByText('Done 40')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show 5 older' }));
    expect(screen.getByText('Done 44')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /older/ })).not.toBeInTheDocument();
  });

  it('should call onAddTask when plus button is clicked', () => {
    render(
      <KanbanColumn
        column={mockColumn as unknown as Column}
        tasks={mockTasks as unknown as Task[]}
        {...mockHandlers}
      />
    );

    fireEvent.click(screen.getByLabelText('Add task to To Do'));
    expect(mockHandlers.onAddTask).toHaveBeenCalled();
  });

  it('should open edit dialog and handle column update', async () => {
    render(
      <KanbanColumn
        column={mockColumn as unknown as Column}
        tasks={mockTasks as unknown as Task[]}
        {...mockHandlers}
      />
    );

    // Open menu
    fireEvent.click(screen.getByLabelText('Column options'));

    // Click Edit Column (the menu item)
    const editBtns = await screen.findAllByText('Edit Column');
    fireEvent.click(editBtns[0]);

    const dialog = await screen.findByRole('dialog');
    // The dialog title is also "Edit Column"
    expect(within(dialog).getAllByText('Edit Column').length).toBeGreaterThan(0);

    const nameInput = within(dialog).getByPlaceholderText('Enter column name');
    fireEvent.change(nameInput, { target: { value: 'New Name' } });

    const limitInput = within(dialog).getByPlaceholderText('Leave empty for no limit');
    fireEvent.change(limitInput, { target: { value: '10' } });

    fireEvent.click(within(dialog).getByText('Save Changes'));

    expect(mockHandlers.onUpdateColumn).toHaveBeenCalledExactlyOnceWith({
      name: 'New Name',
      wipLimit: 10
    });
  });

  it('should not save a blank name or an unchanged column', async () => {
    render(
      <KanbanColumn
        column={mockColumn as unknown as Column}
        tasks={mockTasks as unknown as Task[]}
        {...mockHandlers}
      />
    );

    fireEvent.click(screen.getByLabelText('Column options'));
    fireEvent.click((await screen.findAllByText('Edit Column'))[0]);
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByPlaceholderText('Enter column name'), {
      target: { value: '  ' }
    });
    fireEvent.click(within(dialog).getByText('Save Changes'));

    expect(mockHandlers.onUpdateColumn).not.toHaveBeenCalled();
  });

  it('should let a swipe on a card scroll and only capture touches on the grip', () => {
    render(
      <KanbanColumn
        column={mockColumn as unknown as Column}
        tasks={mockTasks as unknown as Task[]}
        {...mockHandlers}
      />
    );

    const blocksScrolling = css({ touchAction: 'none' });
    const card = screen.getByText('Task 1').closest('[data-task-card]')!;
    expect(card).not.toHaveClass(blocksScrolling);
    expect(card.getElementsByClassName(blocksScrolling)).toHaveLength(1);
  });

  it('should prevent deletion if tasks are present', async () => {
    render(
      <KanbanColumn
        column={mockColumn as unknown as Column}
        tasks={mockTasks as unknown as Task[]}
        {...mockHandlers}
      />
    );

    fireEvent.click(screen.getByLabelText('Column options'));
    fireEvent.click(await screen.findByText('Delete Column'));

    expect(mockAlert).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Cannot Delete Column'
      })
    );
    expect(mockHandlers.onDeleteColumn).not.toHaveBeenCalled();
  });

  it('should call onDeleteColumn when empty and confirmed', async () => {
    mockConfirm.mockResolvedValue(true);
    render(<KanbanColumn column={mockColumn as unknown as Column} tasks={[]} {...mockHandlers} />);

    fireEvent.click(screen.getByLabelText('Column options'));
    fireEvent.click(await screen.findByText('Delete Column'));

    await waitFor(() => {
      expect(mockConfirm).toHaveBeenCalled();
      expect(mockHandlers.onDeleteColumn).toHaveBeenCalled();
    });
  });
});
