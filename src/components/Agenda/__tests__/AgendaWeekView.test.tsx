import type { DndContextProps, DragEndEvent } from '@dnd-kit/core';
import { act, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CalendarEvent, Habit } from '../../../shared/types/calendar';
import { bucketEvents } from '../agendaEvents';
import { AgendaWeekView } from '../AgendaWeekView';
import { createHandlers } from './taskHandlers';

const { dnd } = vi.hoisted(() => ({ dnd: { props: {} as DndContextProps } }));

vi.mock('@dnd-kit/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@dnd-kit/core')>();
  return {
    ...actual,
    DndContext: (props: DndContextProps) => {
      dnd.props = props;
      return <actual.DndContext {...props} />;
    }
  };
});
vi.mock('../../QuickAdd/openQuickAdd', () => ({ openQuickAdd: vi.fn() }));

const today = '2026-12-24';
const task = (title: string, dueDate: string, extra: Partial<CalendarEvent> = {}) =>
  ({ id: title, title, type: 'task', completed: false, dueDate, ...extra }) as CalendarEvent;
const dentist = task('Dentist', '2026-12-24T15:00:00+09:00', { priority: 'high' });
const events = [
  dentist,
  task('Meeting', '2026-12-24T18:00:00+09:00', { type: 'external' }),
  task('Live', '2026-12-26T19:00:00+09:00', { labels: ['event', 'status:secured'] })
];
const habit = (checkDate: string): Habit => ({
  id: 'h1',
  name: 'Stretch',
  frequency: 'daily',
  active: true,
  completedToday: false,
  currentStreak: 3,
  checkDate
});

const show = (isWide: boolean) => {
  vi.mocked(window.matchMedia).mockImplementation(
    (media) =>
      ({
        media,
        matches: isWide,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      }) as unknown as MediaQueryList
  );
  const handlers = {
    ...createHandlers(),
    onToggleHabits: vi.fn(),
    onSelectDate: vi.fn(),
    onOpenDay: vi.fn(),
    onTaskDrop: vi.fn()
  };
  render(
    <AgendaWeekView
      selectedDate={today}
      today={today}
      byDay={bucketEvents(events, today, 'week').byDay}
      habits={[habit('2026-12-24'), habit('2026-12-25')]}
      {...handlers}
    />
  );
  return handlers;
};

const drop = (event: CalendarEvent, day: string) =>
  act(async () =>
    dnd.props.onDragEnd?.({
      active: { data: { current: { event, originalDate: today } } },
      over: { id: day }
    } as unknown as DragEndEvent)
  );

describe('AgendaWeekView', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(`${today}T12:00:00+09:00`), toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('on a wide screen', () => {
    it('shows seven days with times, habits and answers in words', () => {
      show(true);
      expect(screen.getAllByRole('button', { name: /^Open \w+day, December/ })).toHaveLength(7);
      expect(screen.getByText('15:00')).toBeInTheDocument();
      expect(screen.getByTitle('Ticket secured')).toBeInTheDocument();
      expect(screen.getByText('High')).toBeInTheDocument();
      expect(screen.getAllByRole('checkbox', { name: 'Stretch' })).toHaveLength(2);
      expect(
        screen.queryByRole('checkbox', { name: 'Complete task: Meeting' })
      ).not.toBeInTheDocument();
    });

    it('opens a task, a day, and toggles tasks and habits', async () => {
      const user = userEvent.setup();
      const handlers = show(true);
      await user.click(screen.getByRole('button', { name: 'Dentist' }));
      expect(handlers.onTaskClick).toHaveBeenCalledWith(dentist);
      await user.click(screen.getByRole('checkbox', { name: 'Complete task: Dentist' }));
      expect(handlers.onToggleComplete).toHaveBeenCalledWith(dentist);
      await user.click(screen.getAllByRole('checkbox', { name: 'Stretch' })[1]);
      expect(handlers.onToggleHabits).toHaveBeenCalledWith([
        { habitId: 'h1', date: '2026-12-25', completed: true }
      ]);
      await user.click(screen.getByRole('button', { name: 'Open Friday, December 25' }));
      expect(handlers.onOpenDay).toHaveBeenCalledWith('2026-12-25');
    });

    it('moves a dropped task and keeps its time', async () => {
      const { onTaskDrop } = show(true);
      await drop(dentist, '2026-12-26');
      expect(onTaskDrop).toHaveBeenCalledWith(dentist, new Date('2026-12-26T15:00:00+09:00'));
      await drop(dentist, today);
      expect(onTaskDrop).toHaveBeenCalledTimes(1);
    });
  });

  describe('on a narrow screen', () => {
    it('shows a strip of days and the tasks of the selected one', async () => {
      const user = userEvent.setup();
      const handlers = show(false);
      const strip = screen.getByRole('group', { name: 'Days of the week' });
      expect(within(strip).getAllByRole('button')).toHaveLength(7);
      expect(
        within(strip).getByRole('button', { name: 'Thursday, December 24, 1 open' })
      ).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByText('Dentist')).toBeInTheDocument();
      expect(screen.queryByText('Live')).not.toBeInTheDocument();

      await user.click(
        within(strip).getByRole('button', { name: 'Saturday, December 26, 1 open' })
      );
      expect(handlers.onSelectDate).toHaveBeenCalledWith('2026-12-26');
      await user.click(screen.getByRole('button', { name: 'Open day' }));
      expect(handlers.onOpenDay).toHaveBeenCalledWith(today);
    });

    it('offers a grip for tasks, not for calendar entries, and ticks habits', async () => {
      const user = userEvent.setup();
      const { onToggleHabits } = show(false);
      expect(
        screen
          .getAllByRole('button', { name: /to another day$/ })
          .map((grip) => grip.getAttribute('aria-label'))
      ).toEqual(['Move Dentist to another day']);
      await user.click(screen.getByRole('button', { name: 'Complete all' }));
      expect(onToggleHabits).toHaveBeenCalledWith([
        { habitId: 'h1', date: today, completed: true }
      ]);
    });
  });
});
