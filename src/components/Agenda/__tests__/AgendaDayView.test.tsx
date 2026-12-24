import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CalendarEvent } from '../../../shared/types/calendar';
import { AgendaDayView } from '../AgendaDayView';
import { createHandlers } from './taskHandlers';

const { openQuickAdd } = vi.hoisted(() => ({ openQuickAdd: vi.fn() }));
vi.mock('../../QuickAdd/openQuickAdd', () => ({ openQuickAdd }));

const today = '2026-12-24';
const event = (title: string, time?: string, extra: Partial<CalendarEvent> = {}) =>
  ({
    id: title,
    title,
    type: 'task',
    completed: false,
    dueDate: `${today}T${time ?? '00:00'}:00+09:00`,
    ...extra
  }) as CalendarEvent;

const show = (events: CalendarEvent[], selectedDate = today) => {
  const handlers = createHandlers();
  render(<AgendaDayView selectedDate={selectedDate} today={today} events={events} {...handlers} />);
  return handlers;
};
const rows = () => screen.getAllByRole('group').map((row) => row.getAttribute('aria-label'));

describe('AgendaDayView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ now: new Date(`${today}T12:00:00+09:00`), toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('lists the day by time and puts declined events last', () => {
    show([
      event('Declined live', '09:00', { labels: ['event', 'status:not_going'] }),
      event('Dentist', '15:00'),
      event('Batteries')
    ]);
    expect(rows()).toEqual(['Batteries', 'Dentist', 'Declined live']);
    expect(screen.getByRole('heading', { level: 2, name: 'Today' })).toBeInTheDocument();
    expect(screen.getByText('All day')).toBeInTheDocument();
    expect(screen.getByText('15:00')).toBeInTheDocument();
  });

  it('marks only the next timed task', () => {
    show([event('Morning', '09:00'), event('Dentist', '15:00'), event('Live', '19:00')]);
    const marked = screen
      .getAllByRole('group')
      .filter((row) => row.getAttribute('data-next') === 'true');
    expect(marked.map((row) => row.getAttribute('aria-label'))).toEqual(['Dentist']);
  });

  it('counts open and finished tasks', () => {
    show([event('Dentist', '15:00'), event('Call', '09:00', { completed: true })]);
    expect(screen.getByText('1 open, 1 done')).toBeInTheDocument();
  });

  it('offers Quick Add on an empty day', async () => {
    const user = userEvent.setup();
    show([], '2026-12-25');
    expect(screen.getByText('Nothing due on Fri, Dec 25')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add task' }));
    expect(openQuickAdd).toHaveBeenCalledWith('2026-12-25');
  });

  it('completes, opens and moves between rows by keyboard', async () => {
    const user = userEvent.setup();
    const handlers = show([event('Dentist', '15:00'), event('Live', '19:00')]);
    const [first, second] = screen.getAllByRole('group');
    first.focus();
    await user.keyboard('{ArrowDown}');
    expect(second).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(handlers.onTaskClick).toHaveBeenCalledTimes(1);
    await user.keyboard(' ');
    expect(handlers.onToggleComplete).toHaveBeenCalledTimes(1);
  });

  it('does not open a task when its checkbox is used', async () => {
    const user = userEvent.setup();
    const handlers = show([event('Dentist', '15:00')]);
    await user.click(within(screen.getByRole('group')).getByRole('checkbox'));
    expect(handlers.onToggleComplete).toHaveBeenCalledTimes(1);
    expect(handlers.onTaskClick).not.toHaveBeenCalled();
  });
});
