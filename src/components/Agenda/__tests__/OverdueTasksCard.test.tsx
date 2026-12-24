import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CalendarEvent } from '../../../shared/types/calendar';
import { OverdueTasksCard } from '../OverdueTasksCard';
import { createHandlers } from './taskHandlers';

const task = (id: string, day: number, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id,
  title: `Task ${id}`,
  type: 'task',
  completed: false,
  dueDate: `2026-12-${String(day).padStart(2, '0')}T10:00:00+09:00`,
  ...extra
});

const show = (overdueTasks: CalendarEvent[]) => {
  const { onCreateCopy: _, ...handlers } = createHandlers();
  render(<OverdueTasksCard overdueTasks={overdueTasks} {...handlers} />);
  return handlers;
};

describe('OverdueTasksCard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-24T12:00:00+09:00'), toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows four rows first and the rest on request', async () => {
    const user = userEvent.setup();
    show([8, 9, 10, 11, 12, 13].map((day) => task(`${day}`, day)));
    expect(screen.getByRole('heading', { level: 2, name: 'Overdue' })).toBeInTheDocument();
    expect(screen.getByText('6, oldest 16 days')).toBeInTheDocument();
    expect(screen.getByText('Dec 8')).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(4);

    await user.click(screen.getByRole('button', { name: 'Show all 6' }));
    expect(screen.getAllByRole('checkbox')).toHaveLength(6);
    await user.click(screen.getByRole('button', { name: 'Show fewer' }));
    expect(screen.getAllByRole('checkbox')).toHaveLength(4);
  });

  it('moves the latest date of each task and says what stays', async () => {
    const user = userEvent.setup();
    const older = task('weekly', 9, { recurringPattern: 'weekly', instanceDate: '2026-12-09' });
    const latest = task('weekly', 16, { recurringPattern: 'weekly', instanceDate: '2026-12-16' });
    const single = task('single', 20);
    const live = task('live', 12, { labels: ['event'] });
    const { onCarryOver } = show([older, live, latest, single]);

    await user.click(screen.getByRole('button', { name: 'Carry over all' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Carry over 2 tasks')).toBeInTheDocument();
    expect(dialog).toHaveTextContent('Of a repeating task only the latest missed date moves.');
    expect(dialog).toHaveTextContent('1 event keeps its own date.');
    await user.click(within(dialog).getByRole('button', { name: 'Carry over' }));
    expect(onCarryOver).toHaveBeenCalledWith([latest, single], '2026-12-24');
  });

  it('carries one task over from its menu', async () => {
    const user = userEvent.setup();
    const single = task('single', 20);
    const { onCarryOver } = show([single]);
    await user.click(screen.getByLabelText('Task actions'));
    await user.click(await screen.findByRole('menuitem', { name: 'Carry Over' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Carry over' }));
    expect(onCarryOver).toHaveBeenCalledWith([single], '2026-12-24');
  });

  it('hides the button when only events are left, and itself when nothing is', () => {
    show([task('live', 12, { labels: ['event'] })]);
    expect(screen.queryByRole('button', { name: /Carry over/ })).not.toBeInTheDocument();
    const { onCreateCopy: _, ...handlers } = createHandlers();
    const { container } = render(<OverdueTasksCard overdueTasks={[]} {...handlers} />);
    expect(container.firstChild).toBeNull();
  });
});
