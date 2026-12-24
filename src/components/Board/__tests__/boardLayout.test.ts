import { describe, it, expect } from 'vitest';
import type { Column, Task } from '../../../shared/types';
import { buildLayout, orderColumns, placeTask } from '../boardLayout';

const column = (id: string, taskOrder: string[] = []) => ({ id, name: id, taskOrder }) as Column;
const task = (id: string, columnId: string) => ({ id, columnId, title: id }) as Task;

describe('orderColumns', () => {
  it('should show columns that are missing from the saved order last', () => {
    const ordered = orderColumns(
      [column('lost'), column('done'), column('todo')],
      ['todo', 'done']
    );
    expect(ordered.map(({ id }) => id)).toEqual(['todo', 'done', 'lost']);
  });
});

describe('buildLayout', () => {
  it('should follow the saved order, drop stale IDs and append the rest', () => {
    const layout = buildLayout(
      [column('todo', ['b', 'gone', 'a', 'b']), column('done')],
      [task('a', 'todo'), task('b', 'todo'), task('c', 'todo'), task('d', 'done')]
    );
    expect(layout).toEqual({ todo: ['b', 'a', 'c'], done: ['d'] });
  });
});

describe('buildLayout for a Done column', () => {
  it('should put the latest completion first, whatever the saved order', () => {
    const done = { ...column('col', ['a', 'b', 'c']), name: 'Done' };
    const completed = (id: string, completedAt: string) => ({ ...task(id, 'col'), completedAt });
    const layout = buildLayout(
      [done],
      [
        completed('a', '2026-12-01T00:00:00Z'),
        completed('b', '2026-12-24T00:00:00Z'),
        { ...task('c', 'col'), updatedAt: '2026-12-10T00:00:00Z' }
      ]
    );
    expect(layout).toEqual({ col: ['b', 'c', 'a'] });
  });
});

describe('placeTask', () => {
  const layout = { todo: ['a', 'b', 'c'], done: ['x', 'y'], empty: [] };

  it.each([
    ['down within a column', 'a', 'c', false, { columnId: 'todo', taskIds: ['b', 'c', 'a'] }],
    ['up within a column', 'c', 'a', false, { columnId: 'todo', taskIds: ['c', 'a', 'b'] }],
    ['above a card elsewhere', 'a', 'y', false, { columnId: 'done', taskIds: ['x', 'a', 'y'] }],
    ['below a card elsewhere', 'a', 'y', true, { columnId: 'done', taskIds: ['x', 'y', 'a'] }],
    ['into an empty column', 'a', 'empty', false, { columnId: 'empty', taskIds: ['a'] }],
    [
      'onto free space of a column',
      'a',
      'done',
      true,
      { columnId: 'done', taskIds: ['x', 'y', 'a'] }
    ]
  ])('should place a card %s', (_name, taskId, overId, isBelow, expected) => {
    expect(placeTask(layout, taskId, overId, isBelow)).toEqual(expected);
  });

  it('should do nothing when the card stays where it was', () => {
    expect(placeTask(layout, 'b', 'b')).toBeNull();
    expect(placeTask(layout, 'c', 'todo')).toBeNull();
    expect(placeTask(layout, 'a', 'unknown')).toBeNull();
  });
});
