import type { CalendarEvent, ExtendedTask } from '../../shared/types/calendar';
import { isTaskCompleted } from '../../shared/utils/taskCompletion';

export type ListedTask = ExtendedTask & {
  completed?: boolean;
  noteId?: string | null;
  nextDueDate?: string | null;
};

export interface TaskFilters {
  search: string;
  priority: string;
  status: string;
  boardId: string;
}

const PRIORITY_WEIGHT: Record<string, number> = { urgent: 4, high: 3, medium: 2, low: 1 };

export const dueAt = (
  task: Pick<ListedTask, 'recurringPattern' | 'dueDate' | 'nextDueDate'>
): string | undefined => (task.recurringPattern ? task.nextDueDate : task.dueDate) ?? undefined;

export const toEvent = (task: ListedTask): CalendarEvent => ({
  ...task,
  type: 'task',
  dueDate: dueAt(task)
});

const dueTime = (task: ListedTask) => {
  const due = dueAt(task);
  return due ? new Date(due).getTime() : Infinity;
};

const matchesSearch = (task: ListedTask, words: string[]) => {
  const texts = [task.title, task.description, task.boardName, ...(task.labels ?? [])];
  return words.every((word) => texts.some((text) => text?.toLowerCase().includes(word)));
};

export function listTasks(tasks: ListedTask[], filters: TaskFilters): ListedTask[] {
  const words = filters.search.toLowerCase().split(/\s+/).filter(Boolean);

  return tasks
    .filter(
      (task) =>
        matchesSearch(task, words) &&
        (filters.priority === 'all' || task.priority === filters.priority) &&
        (filters.status === 'all' || isTaskCompleted(task) === (filters.status === 'completed')) &&
        (filters.boardId === 'all' || task.boardId === filters.boardId)
    )
    .toSorted((a, b) => {
      const completedFirst = Number(isTaskCompleted(a)) - Number(isTaskCompleted(b));
      if (completedFirst !== 0) return completedFirst;
      if (dueTime(a) !== dueTime(b)) return dueTime(a) - dueTime(b);
      return (PRIORITY_WEIGHT[b.priority ?? ''] ?? 0) - (PRIORITY_WEIGHT[a.priority ?? ''] ?? 0);
    });
}

export function summarizeTasks(tasks: ListedTask[], now = new Date()) {
  const open = tasks.filter((task) => !isTaskCompleted(task));
  const due = open.flatMap((task) => dueAt(task) ?? []).map((date) => new Date(date));

  return {
    total: tasks.length,
    completed: tasks.length - open.length,
    urgent: open.filter((task) => task.priority === 'urgent').length,
    dueToday: due.filter((date) => date.toDateString() === now.toDateString()).length,
    overdue: due.filter((date) => date < now).length
  };
}

export function groupByBoard(tasks: ListedTask[]) {
  const groups = new Map<string, { name: string; tasks: ListedTask[] }>();
  for (const task of tasks) {
    const group = groups.get(task.boardId) ?? { name: task.boardName, tasks: [] };
    group.tasks.push(task);
    groups.set(task.boardId, group);
  }
  return [...groups.entries()].map(([boardId, group]) => ({ boardId, ...group }));
}
