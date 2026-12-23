import type { SimpleSubtask, Task } from '../../shared/types';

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
