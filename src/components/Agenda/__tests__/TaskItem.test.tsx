import type { ComponentProps } from 'react';
import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { TaskItem } from '../TaskItem';
import type { CalendarEvent } from '../../../shared/types/calendar';
import { toJstDateKey } from '../../../shared/utils/timezone';

describe('TaskItem', () => {
  const mockEvent: CalendarEvent = {
    id: 'task-1',
    title: 'Test Task',
    priority: 'high',
    dueDate: '2024-12-25T10:00:00Z',
    labels: ['work', 'urgent'],
    noteId: 'note-1',
    completed: false,
    type: 'task'
  };

  const onToggleComplete = vi.fn();
  const onTaskClick = vi.fn();

  it('should render task details correctly', () => {
    render(
      <TaskItem event={mockEvent} onToggleComplete={onToggleComplete} onTaskClick={onTaskClick} />
    );

    expect(screen.getByText('Test Task')).toBeInTheDocument();
    expect(screen.getByText('High')).toBeInTheDocument();
    expect(screen.getByText('work')).toBeInTheDocument();
    expect(screen.getByText('urgent')).toBeInTheDocument();
    expect(screen.getByText('Note')).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
  });

  it('should call onToggleComplete when checkbox is clicked', async () => {
    const user = userEvent.setup();
    render(
      <TaskItem event={mockEvent} onToggleComplete={onToggleComplete} onTaskClick={onTaskClick} />
    );

    await user.click(screen.getByRole('checkbox'));
    expect(onToggleComplete).toHaveBeenCalled();
  });

  it('should call onTaskClick when task card is clicked', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <TaskItem event={mockEvent} onToggleComplete={onToggleComplete} onTaskClick={onTaskClick} />
    );

    // The card is the first child of the fragment
    await user.click(container.firstChild as HTMLElement);
    expect(onTaskClick).toHaveBeenCalled();
  });

  it('should render external event differently', () => {
    const externalEvent: CalendarEvent = {
      ...mockEvent,
      type: 'external',
      externalCalendarName: 'Google Cal',
      externalCalendarColor: 'blue'
    };

    render(
      <TaskItem
        event={externalEvent}
        onToggleComplete={onToggleComplete}
        onTaskClick={onTaskClick}
      />
    );

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByText('Google Cal')).toBeInTheDocument();
  });

  const at = (dueDate: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
    ...mockEvent,
    labels: [],
    dueDate,
    ...extra
  });
  const show = (event: CalendarEvent, props: Partial<ComponentProps<typeof TaskItem>> = {}) =>
    render(
      <TaskItem
        event={event}
        onToggleComplete={onToggleComplete}
        onTaskClick={onTaskClick}
        {...props}
      />
    );

  it('should carry an overdue task over to a chosen day and keep its checkbox', async () => {
    const user = userEvent.setup();
    const onCarryOver = vi.fn();
    show(at('2020-01-01T00:30:00Z'), { onCarryOver });

    expect(screen.getByRole('checkbox')).toBeInTheDocument();
    await user.click(screen.getByText('Carry Over'));
    await user.click(await screen.findByRole('button', { name: 'Move Task' }));
    expect(onCarryOver).toHaveBeenCalledWith(toJstDateKey(new Date()));
  });

  it('should not offer to carry over a concert, an open task or a declined event', () => {
    const past = '2020-01-01T00:30:00Z';
    const future = new Date(Date.now() + 3600000).toISOString();
    const onCarryOver = vi.fn();
    const { unmount } = show(at(past, { labels: ['event'] }), { onCarryOver });
    expect(screen.queryByText('Carry Over')).not.toBeInTheDocument();
    unmount();

    show(at(future), { onCarryOver });
    show(at(past, { labels: ['status:not_going'] }), { onCarryOver });
    expect(screen.queryByText('Carry Over')).not.toBeInTheDocument();
    expect(screen.getByText('Not going')).toBeInTheDocument();
  });

  it('should show the clock time in JST and no countdown for a date-only task today', () => {
    const today = toJstDateKey(new Date());
    const { unmount } = show(at('2030-05-01T18:30:00+09:00'));
    expect(screen.getByText('18:30')).toBeInTheDocument();
    unmount();

    show(at(`${today}T00:00:00+09:00`), { onCarryOver: vi.fn() });
    expect(screen.queryByText(/Overdue/)).not.toBeInTheDocument();
    expect(screen.queryByText('Carry Over')).not.toBeInTheDocument();
  });

  it('should offer to skip one date of a repeating task', async () => {
    const user = userEvent.setup();
    const onSkip = vi.fn();
    show(
      at('2030-05-01T18:30:00+09:00', { recurringPattern: 'weekly', instanceDate: '2030-05-01' }),
      { onSkip }
    );
    await user.click(screen.getByLabelText('Task actions'));
    await user.click(await screen.findByRole('menuitem', { name: 'Skip This Date' }));
    expect(onSkip).toHaveBeenCalled();
  });
});
