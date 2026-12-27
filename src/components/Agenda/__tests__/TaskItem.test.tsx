import type { ComponentProps } from 'react';
import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { TaskItem } from '../TaskItem';
import type { CalendarEvent } from '../../../shared/types/calendar';
import { shiftDateKey, toJstDateKey } from '../../../shared/utils/timezone';

const labels = (items: HTMLElement[]) => items.map((item) => item.textContent);

describe('TaskItem', () => {
  const mockEvent: CalendarEvent = {
    id: 'task-1',
    title: 'Test Task',
    priority: 'high',
    dueDate: '2024-12-25T10:00:00Z',
    labels: ['event', 'work', 'urgent'],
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
    expect(screen.queryByText('event')).not.toBeInTheDocument();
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

  const openMenu = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByLabelText('Task actions'));
    return screen.findAllByRole('menuitem');
  };

  it('should carry an overdue task over from its menu', async () => {
    const user = userEvent.setup();
    const onCarryOver = vi.fn();
    show(at('2020-01-01T00:30:00Z'), { onCarryOver });
    await openMenu(user);
    await user.click(screen.getByRole('menuitem', { name: 'Carry Over' }));
    await user.click(await screen.findByRole('button', { name: 'Carry over' }));
    expect(onCarryOver).toHaveBeenCalledWith(toJstDateKey(new Date()));
  });

  it.each([
    ['a concert', '2020-01-01T00:30:00Z', ['event']],
    ['a declined event', '2020-01-01T00:30:00Z', ['status:not_going']]
  ])('should not offer to carry over %s', async (_name, dueDate, eventLabels) => {
    const user = userEvent.setup();
    show(at(dueDate, { labels: eventLabels }), { onCarryOver: vi.fn() });
    expect(labels(await openMenu(user)).join()).not.toMatch(/Carry Over|Move to To/);
  });

  it('should not offer another day for a repeating task that has ended', async () => {
    const user = userEvent.setup();
    show({ ...at(''), dueDate: undefined, recurringPattern: 'weekly' }, { onCarryOver: vi.fn() });
    expect(labels(await openMenu(user)).join()).not.toMatch(/Carry Over|Move to To/);
  });

  it('should not offer another day for a finished task', async () => {
    const user = userEvent.setup();
    show(at('2020-01-01T00:30:00Z', { completed: true }), { onCarryOver: vi.fn() });
    expect(labels(await openMenu(user)).join()).not.toMatch(/Carry Over|Move to To/);
  });

  const todayKey = toJstDateKey(new Date());
  const tomorrowKey = shiftDateKey(todayKey, 1);
  it.each([
    ['late', '2020-01-01T00:30:00Z', 'Move to Tomorrow', tomorrowKey],
    ['late', '2020-01-01T00:30:00Z', 'Move to Today', todayKey],
    ['due today', `${todayKey}T00:00:00+09:00`, 'Move to Tomorrow', tomorrowKey],
    ['due tomorrow', `${tomorrowKey}T09:00:00+09:00`, 'Move to Today', todayKey],
    ['without a date', undefined, 'Move to Tomorrow', tomorrowKey]
  ])('should move a task %s in two taps', async (_name, dueDate, name, dateKey) => {
    const user = userEvent.setup();
    const onCarryOver = vi.fn();
    show({ ...at(''), dueDate }, { onCarryOver });
    await openMenu(user);
    await user.click(screen.getByRole('menuitem', { name }));
    expect(onCarryOver).toHaveBeenCalledWith(dateKey);
  });

  it('should not offer the day a task already has', async () => {
    const user = userEvent.setup();
    show(at(`${tomorrowKey}T09:00:00+09:00`), { onCarryOver: vi.fn() });
    const offered = labels(await openMenu(user));
    expect(offered).toContain('Move to Today');
    expect(offered).not.toContain('Move to Tomorrow');
  });

  it('should say in words what the owner answered', () => {
    const { unmount } = show(
      at('2030-05-01T18:30:00+09:00', { labels: ['event', 'status:secured', 'eventernote:1'] })
    );
    expect(screen.getByText('Ticket secured')).toBeInTheDocument();
    expect(screen.queryByText(/status:|eventernote/)).not.toBeInTheDocument();
    unmount();

    show(
      at('2030-05-01T18:30:00+09:00', {
        title: '[Provisional] Spring Tour',
        labels: ['event', 'status:not_going']
      })
    );
    expect(screen.getByText('Spring Tour')).toBeInTheDocument();
    expect(screen.getByText('Provisional')).toBeInTheDocument();
    expect(screen.getByText('Not going')).toBeInTheDocument();
    expect(screen.queryByText('Ticket secured')).not.toBeInTheDocument();
  });

  it('should show the date and time in JST', () => {
    show(at('2030-05-01T18:30:00+09:00'));
    expect(screen.getByText('May 1')).toBeInTheDocument();
    expect(screen.getByText('18:30')).toBeInTheDocument();
  });

  it('should keep the link reachable from the menu', async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    show(at('2030-05-01T18:30:00+09:00', { link: 'https://example.com/live' }));
    await openMenu(user);
    await user.click(screen.getByRole('menuitem', { name: 'Open Link' }));
    expect(open).toHaveBeenCalledWith('https://example.com/live', '_blank', 'noopener,noreferrer');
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
