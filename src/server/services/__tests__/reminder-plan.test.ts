import { describe, expect, it } from 'vitest';
import { buildExceptionsMap } from '../../utils/recurring';
import { planReminders, type ReminderTask } from '../reminder-plan';

const task = (overrides: Partial<ReminderTask> = {}): ReminderTask => ({
  id: 't1',
  userId: 'u1',
  title: 'Dentist',
  dueDate: new Date('2026-12-26T10:00:00+09:00'),
  labels: [],
  recurringPattern: null,
  recurringEndDate: null,
  reminderMinutesBefore: null,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  column: { name: 'To Do', board: { id: 'b1', settings: {} } },
  ...overrides
});

const jst = (date: Date) =>
  new Date(date.getTime() + 9 * 3600000).toISOString().slice(5, 16).replace('T', ' ');
const plan = (
  overrides: Partial<ReminderTask> = {},
  now = '2026-12-24T12:00:00+09:00',
  state: Parameters<typeof planReminders>[1] = {}
) =>
  planReminders(task(overrides), state, new Date(now)).map(
    ({ reminderTime, message }) => `${jst(reminderTime)} ${message}`
  );

describe('planReminders', () => {
  it('spreads reminders before a one-off task', () => {
    expect(plan()).toEqual([
      '12-25 10:00 Task due in 1 day: Dentist',
      '12-25 22:00 Task due in 12 hours: Dentist',
      '12-26 07:00 Task due in 3 hours: Dentist',
      '12-26 09:00 Task due in 1 hour: Dentist',
      '12-26 09:45 Task due in 15 minutes: Dentist',
      '12-26 10:00 Task due at deadline: Dentist'
    ]);
  });

  it.each([
    ['09:00', ['25 09:00', '25 22:00', '26 08:00', '26 08:45', '26 09:00']],
    ['05:00', ['24 22:00', '25 22:00', '26 04:00', '26 04:45', '26 05:00']],
    ['23:30', ['25 22:00', '26 17:30', '26 20:30', '26 22:30', '26 23:15', '26 23:30']]
  ])('sends early notices for %s in the evening instead of at night', (time, expected) => {
    const planned = plan({ dueDate: new Date(`2026-12-26T${time}:00+09:00`) });
    expect(planned.map((line) => line.slice(3, 11))).toEqual(expected);
  });

  it('says the time left in hours and minutes', () => {
    const text = (due: string) => plan({ dueDate: new Date(due) }).join('\n');
    expect(text('2026-12-26T09:30:00+09:00')).toContain('22:00 Task due in 11 hours 30 minutes');
    expect(text('2026-12-26T23:59:59+09:00')).toContain('22:00 Task due in 26 hours: Dentist');
  });

  it('keeps a lead time the owner chose, even at night', () => {
    const planned = plan({
      dueDate: new Date('2026-12-26T09:00:00+09:00'),
      reminderMinutesBefore: 300
    });
    expect(planned).toContain('12-26 04:00 Task due in 5 hours: Dentist');
  });

  it('adds a custom lead time and leaves out moments that have passed', () => {
    expect(plan({ reminderMinutesBefore: 30 }, '2026-12-26T09:20:00+09:00')).toEqual([
      '12-26 09:30 Task due in 30 minutes: Dentist',
      '12-26 09:45 Task due in 15 minutes: Dentist',
      '12-26 10:00 Task due at deadline: Dentist'
    ]);
  });

  it('reminds in the morning for a task without a time', () => {
    expect(plan({ dueDate: new Date('2026-12-26T00:00:00+09:00') })).toEqual([
      '12-25 09:00 Task due tomorrow: Dentist',
      '12-26 09:00 Task due today: Dentist'
    ]);
  });

  it.each([
    ['a completed task', { column: { name: 'Completed', board: null } }],
    ['a declined event', { labels: ['event', 'status:not_going'] }],
    ['a task without a date', { dueDate: null }],
    [
      'a board without automatic reminders',
      { column: { name: 'To Do', board: { id: 'b1', settings: { enableAutoReminders: false } } } }
    ]
  ])('plans nothing for %s', (_name, overrides) => {
    expect(plan(overrides)).toEqual([]);
  });

  it('plans nothing without a due date', () => {
    expect(plan({ dueDate: null })).toEqual([]);
    expect(plan({ dueDate: null, recurringPattern: 'daily' })).toEqual([]);
  });

  describe('repeating tasks', () => {
    const series = {
      title: 'Radio',
      dueDate: new Date('2026-12-01T18:00:00+09:00'),
      recurringPattern: 'daily'
    };

    it('reminds once for each of the next dates, long after the first one', () => {
      expect(plan(series)).toEqual([
        '12-24 17:45 Task due in 15 minutes: Radio',
        '12-25 17:45 Task due in 15 minutes: Radio'
      ]);
    });

    it('leaves out completed and skipped dates and follows moved ones', () => {
      const state = {
        completionMap: new Map([['t1', new Set(['2026-12-24'])]]),
        exceptionsMap: buildExceptionsMap([
          { taskId: 't1', instanceDate: '2026-12-25', kind: 'skip' },
          {
            taskId: 't1',
            instanceDate: '2026-12-20',
            kind: 'move',
            movedTo: '2026-12-24T20:00:00+09:00',
            titleOverride: 'Radio special'
          }
        ])
      };
      expect(plan(series, undefined, state)).toEqual([
        '12-24 19:45 Task due in 15 minutes: Radio special'
      ]);
    });

    it('stops after the last date', () => {
      expect(plan({ ...series, recurringEndDate: new Date('2026-12-24T23:59:59+09:00') })).toEqual([
        '12-24 17:45 Task due in 15 minutes: Radio'
      ]);
    });
  });
});
