import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Habit } from '../../../shared/types/calendar';
import { HabitsCard } from '../HabitsCard';

const habits: Habit[] = [
  {
    id: 'h1',
    name: 'Exercise',
    frequency: 'daily',
    active: true,
    completedToday: false,
    currentStreak: 5,
    link: 'https://example.com/gym'
  },
  { id: 'h2', name: 'Read', frequency: 'daily', active: true, completedToday: true }
];

const show = (props: Partial<React.ComponentProps<typeof HabitsCard>> = {}) => {
  const handlers = { onToggleHabit: vi.fn(), onCompleteAll: vi.fn() };
  render(<HabitsCard habits={habits} isLoading={false} isError={false} {...handlers} {...props} />);
  return handlers;
};

describe('HabitsCard', () => {
  it('shows progress, streaks and links', () => {
    show();
    expect(screen.getByText('1 of 2')).toBeInTheDocument();
    expect(screen.getByText('🔥5')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open link of Exercise' })).toHaveAttribute(
      'href',
      'https://example.com/gym'
    );
    expect(screen.getByRole('checkbox', { name: 'Read' })).toBeChecked();
  });

  it('ticks one habit or all of them', async () => {
    const user = userEvent.setup();
    const { onToggleHabit, onCompleteAll } = show();
    await user.click(screen.getByRole('checkbox', { name: 'Exercise' }));
    expect(onToggleHabit).toHaveBeenCalledWith(habits[0]);
    await user.click(screen.getByRole('button', { name: 'Complete all' }));
    expect(onCompleteAll).toHaveBeenCalled();
  });

  it('hides "Complete all" when every habit is done', () => {
    show({ habits: [habits[1]] });
    expect(screen.queryByRole('button', { name: 'Complete all' })).not.toBeInTheDocument();
  });

  it.each([
    [{ isLoading: true, habits: undefined }, () => screen.getByLabelText('Loading habits')],
    [{ isError: true, habits: undefined }, () => screen.getByText('Error loading habits')],
    [{ habits: [] }, () => screen.getByText('No habits yet')]
  ])('explains an empty card', (props, find) => {
    show(props);
    expect(find()).toBeInTheDocument();
  });
});
