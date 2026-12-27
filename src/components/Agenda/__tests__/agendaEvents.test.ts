import { describe, expect, it } from 'vitest';
import type { CalendarEvent, Habit } from '../../../shared/types/calendar';
import {
  bucketEvents,
  canCarryOver,
  countStats,
  describeDay,
  formatEventTime,
  isPastDue,
  planCarryOver,
  visibleDateKeys
} from '../agendaEvents';
import { shiftDateKey, toJstDateKey } from '../../../shared/utils/timezone';

const now = new Date('2026-12-24T15:00:00+09:00');
const event = (
  id: string,
  dueDate?: string,
  extra: Partial<CalendarEvent> = {}
): CalendarEvent => ({
  id,
  title: id,
  type: 'task',
  completed: false,
  dueDate,
  ...extra
});
const ids = (events: CalendarEvent[]) => events.map(({ id }) => id);

describe('bucketEvents', () => {
  it('keeps a task due at midnight tomorrow out of today', () => {
    const buckets = bucketEvents(
      [
        event('today', '2026-12-24T18:00:00+09:00'),
        event('tomorrow', '2026-12-24T15:00:00.000Z', { instanceDate: '2026-12-24' })
      ],
      '2026-12-24',
      'day'
    );
    expect(ids(buckets.byDay['2026-12-24'])).toEqual(['today']);
    expect(ids(buckets.upcoming)).toEqual(['tomorrow']);
  });

  it('places a moved instance on the day it was moved to', () => {
    const moved = event('radio', '2026-12-24T18:00:00+09:00', {
      recurringPattern: 'weekly',
      instanceDate: '2026-12-22',
      exceptionKind: 'move'
    });
    expect(ids(bucketEvents([moved], '2026-12-24', 'day').byDay['2026-12-24'])).toEqual(['radio']);

    const week = bucketEvents([moved], '2026-12-24', 'week');
    expect(ids(week.byDay['2026-12-24'])).toEqual(['radio']);
    expect(ids(week.byDay['2026-12-22'])).toEqual([]);
  });

  it('separates overdue, upcoming and unscheduled work', () => {
    const buckets = bucketEvents(
      [
        event('someday'),
        event('later', '2026-12-26T09:00:00+09:00'),
        event('late', '2026-12-23T09:00:00+09:00'),
        event('late-done', '2026-12-23T09:00:00+09:00', { completed: true }),
        event('meeting', '2026-12-23T09:00:00+09:00', { type: 'external' }),
        event('declined', '2026-12-26T18:00:00+09:00', { labels: ['event', 'status:not_going'] })
      ],
      '2026-12-24',
      'day'
    );
    expect(ids(buckets.overdue)).toEqual(['late']);
    expect(ids(buckets.upcoming)).toEqual(['later']);
    expect(ids(buckets.unscheduled)).toEqual(['someday']);
  });
});

describe('isPastDue', () => {
  it('gives date-only tasks and events the whole day', () => {
    expect(isPastDue(event('timed', '2026-12-24T14:00:00+09:00'), now)).toBe(true);
    expect(isPastDue(event('date-only', '2026-12-24T00:00:00+09:00'), now)).toBe(false);
    expect(isPastDue(event('date-only', '2026-12-23T00:00:00+09:00'), now)).toBe(true);
    const live = { labels: ['event', 'status:secured'] };
    expect(isPastDue(event('live', '2026-12-24T14:00:00+09:00', live), now)).toBe(false);
    expect(isPastDue(event('live', '2026-12-23T18:00:00+09:00', live), now)).toBe(true);
  });

  it('never applies to declined, external or completed items', () => {
    const due = '2026-12-20T14:00:00+09:00';
    expect(isPastDue(event('a', due, { labels: ['status:not_going'] }), now)).toBe(false);
    expect(isPastDue(event('b', due, { type: 'external' }), now)).toBe(false);
    expect(isPastDue(event('c', due, { completed: true }), now)).toBe(false);
  });
});

describe('agenda helpers', () => {
  it('does not carry over concerts and meetings', () => {
    expect(canCarryOver(event('task'))).toBe(true);
    expect(canCarryOver(event('live', undefined, { labels: ['event'] }))).toBe(false);
    expect(canCarryOver(event('meeting', undefined, { type: 'external' }))).toBe(false);
  });

  it('shows a clock time only when the task has one', () => {
    expect(formatEventTime(event('a', '2026-12-24T18:30:00+09:00'))).toBe('18:30');
    expect(formatEventTime(event('b', '2026-12-24T00:00:00+09:00'))).toBeNull();
    expect(formatEventTime(event('c', '2026-12-24T23:59:59+09:00'))).toBeNull();
  });

  it('starts the week on Sunday', () => {
    expect(visibleDateKeys('2026-12-24', 'week')).toEqual([
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26'
    ]);
  });
});

describe('countStats', () => {
  const habits = [{ completedToday: true }, { completedToday: false }] as Habit[];

  it('counts overdue work and finished habits, but not meetings or declined events', () => {
    const buckets = bucketEvents(
      [
        event('late', '2026-12-22T09:00:00+09:00'),
        event('open', '2026-12-24T18:00:00+09:00'),
        event('done', '2026-12-24T09:00:00+09:00', { completed: true }),
        event('meeting', '2026-12-24T10:00:00+09:00', { type: 'external' }),
        event('declined', '2026-12-24T18:00:00+09:00', { labels: ['status:not_going'] })
      ],
      '2026-12-24',
      'day'
    );
    expect(countStats(buckets, habits, now)).toEqual({
      todo: 2,
      overdue: 1,
      completed: 2,
      total: 4
    });
  });

  it('counts missed days of the week as overdue', () => {
    const buckets = bucketEvents(
      [event('missed', '2026-12-22T09:00:00+09:00'), event('later', '2026-12-26T09:00:00+09:00')],
      '2026-12-24',
      'week'
    );
    expect(countStats(buckets, [], now)).toEqual({ todo: 1, overdue: 1, completed: 0, total: 2 });
  });
});

describe('describeDay', () => {
  it('names nearby days and counts the others', () => {
    const today = '2026-12-31';
    expect(
      ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-05', '2026-12-20'].map((day) =>
        describeDay(day, today)
      )
    ).toEqual(['Yesterday', 'Today', 'Tomorrow', 'In 5 days', '11 days ago']);
  });
});

describe('planCarryOver', () => {
  const plan = (extra: Partial<CalendarEvent>, dateKey: string) =>
    planCarryOver([{ id: 'p', title: 'p', type: 'task', completed: false, ...extra }], dateKey);
  const tomorrow = shiftDateKey(toJstDateKey(new Date()), 1);

  it('should clear older missed dates only when the moved one is late', () => {
    expect(plan({ dueDate: '2020-01-01T10:00:00+09:00' }, tomorrow).mergeMissed).toBe(true);
    expect(plan({ dueDate: `${tomorrow}T10:00:00+09:00` }, tomorrow).mergeMissed).toBe(false);
  });

  it('should make a task without a date due all day', () => {
    const today = toJstDateKey(new Date());
    expect(plan({}, today).moves[0].dueDate).toEqual(new Date(`${today}T00:00:00+09:00`));
  });
});
