import type { SimpleSubtask, Task } from '../../shared/types';
import { toJstDateKey } from '../../shared/utils/timezone';

export interface TaskFormValues {
  title: string;
  description: string;
  priority?: Task['priority'] | null;
  columnId?: string;
  dueDate: string | null;
  link: string | null;
  labels: string[];
  subtasks?: SimpleSubtask[];
  recurringPattern: string | null;
  recurringEndDate: string | null;
  reminderMinutesBefore: number | null;
}

export const HOUR_BEFORE = 60;
export const NO_PRIORITY = 'none';

export function readTaskForm(form: HTMLFormElement): TaskFormValues {
  const formData = new FormData(form);
  const text = (name: string) => (formData.get(name) as string | null) ?? '';
  const subtasks = text('subtasks');
  const priority = text('priority');

  return {
    title: text('title'),
    description: text('description'),
    priority: priority === NO_PRIORITY ? null : ((priority || undefined) as Task['priority']),
    columnId: text('columnId') || undefined,
    dueDate: text('dueDate') || null,
    link: text('link') || null,
    labels: JSON.parse(text('labels') || '[]'),
    subtasks: subtasks ? JSON.parse(subtasks) : undefined,
    recurringPattern: text('recurringPattern') || null,
    recurringEndDate: text('recurringEndDate') || null,
    reminderMinutesBefore: Number(text('reminderMinutesBefore')) || null
  };
}

type EditedTask = Pick<
  Task,
  | 'title'
  | 'description'
  | 'priority'
  | 'columnId'
  | 'dueDate'
  | 'link'
  | 'labels'
  | 'subtasks'
  | 'recurringPattern'
  | 'recurringEndDate'
> & { reminderMinutesBefore?: number | null };

const toFormValues = (task: EditedTask): TaskFormValues => ({
  title: task.title,
  description: task.description ?? '',
  priority: task.priority ?? null,
  columnId: task.columnId,
  dueDate: task.dueDate ? new Date(task.dueDate).toISOString() : null,
  link: task.link || null,
  labels: task.labels ?? [],
  subtasks: task.subtasks?.map(({ id, title, completed }) => ({ id, title, completed })),
  recurringPattern: task.recurringPattern || null,
  recurringEndDate:
    task.recurringPattern && task.recurringEndDate ? toJstDateKey(task.recurringEndDate) : null,
  reminderMinutesBefore: task.reminderMinutesBefore || null
});

export function pickTaskChanges(values: TaskFormValues, task: EditedTask): Partial<TaskFormValues> {
  const opened = toFormValues(task);
  const isChanged = (key: string) => {
    const field = key as keyof TaskFormValues;
    return JSON.stringify(values[field]) !== JSON.stringify(opened[field]);
  };
  return Object.fromEntries(Object.entries(values).filter(([key]) => isChanged(key)));
}
