import { describe, it, expect } from 'vitest';
import { groupByBoard, listTasks, summarizeTasks, type ListedTask } from '../taskList';

const NOW = new Date('2026-12-24T12:00:00Z');
const ALL = { search: '', priority: 'all', status: 'all', boardId: 'all' };

const task = (id: string, extra: Partial<ListedTask> = {}) =>
  ({
    id,
    title: id,
    boardId: 'b1',
    boardName: 'Home',
    columnName: 'To Do',
    ...extra
  }) as ListedTask;

const ids = (tasks: ListedTask[]) => tasks.map(({ id }) => id);

describe('listTasks', () => {
  it('should sort open tasks by due date, then priority, with done tasks last', () => {
    const tasks = [
      task('done', { completed: true, dueDate: '2026-01-01' }),
      task('someday'),
      task('later', { dueDate: '2026-12-30' }),
      task('urgent', { priority: 'urgent' }),
      task('sooner', { dueDate: '2026-12-25' })
    ];
    expect(ids(listTasks(tasks, ALL))).toEqual(['sooner', 'later', 'urgent', 'someday', 'done']);
  });

  it('should place a repeating task by its next date, not by its first one', () => {
    const tasks = [
      task('weekly', {
        recurringPattern: 'weekly',
        dueDate: '2026-01-05',
        nextDueDate: '2026-12-29'
      }),
      task('today', { dueDate: '2026-12-24' })
    ];
    expect(ids(listTasks(tasks, ALL))).toEqual(['today', 'weekly']);
    expect(summarizeTasks(tasks, NOW).overdue).toBe(1);
  });

  it('should search titles, descriptions, labels and board names', () => {
    const tasks = [
      task('Buy milk'),
      task('b', { description: 'oat MILK' }),
      task('c', { labels: ['milk'] }),
      task('d', { boardName: 'Milk run' }),
      task('e')
    ];
    expect(ids(listTasks(tasks, { ...ALL, search: ' milk ' }))).toEqual([
      'Buy milk',
      'b',
      'c',
      'd'
    ]);
  });

  it('should find words in any order across the fields', () => {
    const tasks = [task('Write release notes', { boardName: 'Site' }), task('Release party')];
    expect(ids(listTasks(tasks, { ...ALL, search: 'notes  site release' }))).toEqual([
      'Write release notes'
    ]);
  });

  it('should filter by priority, status and board', () => {
    const tasks = [
      task('a', { priority: 'high' }),
      task('b', { priority: 'high', completed: true }),
      task('c', { priority: 'high', boardId: 'b2' }),
      task('d', { priority: 'low' })
    ];
    const filters = { ...ALL, priority: 'high', status: 'active', boardId: 'b1' };
    expect(ids(listTasks(tasks, filters))).toEqual(['a']);
  });
});

describe('groupByBoard', () => {
  it('should keep boards with the same name apart', () => {
    const groups = groupByBoard([task('a'), task('b', { boardId: 'b2' }), task('c')]);
    expect(groups.map((group) => [group.boardId, ids(group.tasks)])).toEqual([
      ['b1', ['a', 'c']],
      ['b2', ['b']]
    ]);
  });
});
