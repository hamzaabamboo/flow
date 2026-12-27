import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it } from 'vitest';
import type { CalendarEvent, Habit } from '../../../shared/types/calendar';
import { showCompleted, showHabits, showMoved } from '../agendaCache';

const DAY = ['calendar', 'events', '2026-12-27', 'day', 'work'];
const HABITS_TODAY = ['habits', '2026-12-27', 'work', 'day'];
const HABITS_TOMORROW = ['habits', '2026-12-28', 'work', 'day'];

const event = (id: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id,
  title: id,
  type: 'task',
  completed: false,
  dueDate: '2026-12-27T08:00:00.000Z',
  ...extra
});
const habit = (id: string) => ({ id, name: id, completedToday: false }) as Habit;

describe('agendaCache', () => {
  let client: QueryClient;
  const events = () => client.getQueryData<CalendarEvent[]>(DAY)!;
  const done = () => events().flatMap(({ id, completed }) => (completed ? [id] : []));

  beforeEach(() => {
    client = new QueryClient();
    client.setQueryData(DAY, [event('a'), event('b')]);
  });

  it('should take back only the change that failed', async () => {
    const undoA = await showCompleted(client, event('a'), true);
    await showCompleted(client, event('b'), true);
    expect(done()).toEqual(['a', 'b']);

    undoA();
    expect(done()).toEqual(['b']);
  });

  it('should take back two changes that fail in the order they were made', async () => {
    const undoA = await showCompleted(client, event('a'), true);
    const undoB = await showCompleted(client, event('b'), true);
    undoA();
    undoB();
    expect(done()).toEqual([]);
  });

  it.each([
    ['in order', [0, 1]],
    ['in reverse', [1, 0]]
  ])('should end at the saved state when tick and untick both fail %s', async (_name, order) => {
    const undos = [
      await showCompleted(client, event('a'), true),
      await showCompleted(client, event('a'), false)
    ];
    for (const index of order) undos[index]();
    expect(done()).toEqual([]);
  });

  it('should return to the first day when two moves of one task fail', async () => {
    const move = (day: string) =>
      showMoved(client, [{ event: event('a'), dueDate: new Date(`${day}T08:00:00.000Z`) }]);
    const undoFirst = await move('2026-12-28');
    const undoSecond = await move('2026-12-29');
    undoFirst();
    expect(events()[0].dueDate).toBe('2026-12-29T08:00:00.000Z');
    undoSecond();
    expect(events()[0].dueDate).toBe('2026-12-27T08:00:00.000Z');
  });

  it('should leave a newer change of the same task alone', async () => {
    const later = new Date('2026-12-30T00:00:00.000Z');
    const undo = await showMoved(client, [{ event: event('a'), dueDate: new Date(0) }]);
    await showMoved(client, [{ event: event('a'), dueDate: later }]);
    undo();
    expect(events()[0].dueDate).toBe(later.toISOString());
  });

  it('should not list a repeating task twice on the day it joins', async () => {
    const series = { recurringPattern: 'daily' };
    const missed = event('a', {
      ...series,
      instanceDate: '2026-12-26',
      dueDate: '2026-12-26T08:00:00.000Z'
    });
    client.setQueryData(DAY, [missed, event('a', { ...series, instanceDate: '2026-12-27' })]);

    const moves = [{ event: missed, dueDate: new Date('2026-12-27T14:59:59.000Z') }];
    const undoDrag = await showMoved(client, moves);
    expect(events()).toHaveLength(2);
    undoDrag();

    const undo = await showMoved(client, moves, true);
    expect(events().map(({ instanceDate }) => instanceDate)).toEqual(['2026-12-27']);

    undo();
    expect(events()).toHaveLength(2);
    expect(events()).toContainEqual(missed);
  });

  it('should tick a task on the Tasks page too, but only the listed date', async () => {
    const list = ['allTasks', 'work'];
    const weekly = { recurringPattern: 'weekly', instanceDate: '2026-12-27' };
    client.setQueryData(list, [event('a'), event('b', weekly)]);
    await showCompleted(client, event('a'), true);
    await showCompleted(client, event('b', { ...weekly, instanceDate: '2026-12-20' }), true);
    const listed = client.getQueryData<CalendarEvent[]>(list)!;
    expect(listed.map(({ completed }) => completed)).toEqual([true, false]);
  });

  it('should tick a habit only on its own day', async () => {
    client.setQueryData(HABITS_TODAY, [habit('read')]);
    client.setQueryData(HABITS_TOMORROW, [habit('read')]);
    await showHabits(client, [{ habitId: 'read', date: '2026-12-27', completed: true }]);
    expect(client.getQueryData<Habit[]>(HABITS_TODAY)![0].completedToday).toBe(true);
    expect(client.getQueryData<Habit[]>(HABITS_TOMORROW)![0].completedToday).toBe(false);
  });
});
