import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { CalendarEvent } from '../../../shared/types/calendar';
import { UpcomingTasksCard } from '../UpcomingTasksCard';
import { createHandlers } from './taskHandlers';

const task = (title: string, dueDate?: string): CalendarEvent => ({
  id: title,
  title,
  type: 'task',
  completed: false,
  dueDate
});

const show = (upcoming: CalendarEvent[], unscheduled: CalendarEvent[]) => {
  const { onCarryOver: _, onCreateCopy: __, ...handlers } = createHandlers();
  return render(<UpcomingTasksCard upcoming={upcoming} unscheduled={unscheduled} {...handlers} />);
};
const rows = () => screen.queryAllByRole('group').map((row) => row.getAttribute('aria-label'));

describe('UpcomingTasksCard', () => {
  it('stays closed until asked, then lists dated tasks before undated ones', async () => {
    const user = userEvent.setup();
    const ideas = Array.from({ length: 8 }, (_, index) => task(`Idea ${index}`));
    show([task('Trip', '2030-01-05T18:00:00+09:00')], ideas);
    expect(rows()).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Upcoming and unscheduled 9' }));
    expect(rows()).toHaveLength(6);
    expect(rows()[0]).toBe('Trip');
    expect(screen.getByText('Jan 5')).toBeInTheDocument();
    expect(screen.getByText('18:00')).toBeInTheDocument();
    expect(screen.getAllByText('No date')).toHaveLength(5);

    await user.click(screen.getByRole('button', { name: 'Show all 8 tasks without a date' }));
    expect(rows()).toHaveLength(9);
  });

  it('is left out when there is nothing to show', () => {
    expect(show([], []).container.firstChild).toBeNull();
  });
});
