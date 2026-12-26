import { describe, expect, it } from 'vitest';
import type { Task } from '../../../shared/types';
import { pickTaskChanges, type TaskFormValues } from '../taskForm';

const task = {
  id: 't1',
  title: 'Book hotel',
  columnId: 'todo',
  dueDate: '2026-12-28T01:00:00.000Z',
  labels: ['trip'],
  subtasks: [{ id: 's1', taskId: 't1', title: 'Compare', completed: false, order: 0 }],
  recurringPattern: 'weekly',
  recurringEndDate: '2027-03-31T14:59:59.000Z',
  reminderMinutesBefore: 60
} as Task;

const untouched: TaskFormValues = {
  title: 'Book hotel',
  description: '',
  priority: null,
  columnId: 'todo',
  dueDate: '2026-12-28T01:00:00.000Z',
  link: null,
  labels: ['trip'],
  subtasks: [{ id: 's1', title: 'Compare', completed: false }],
  recurringPattern: 'weekly',
  recurringEndDate: '2027-03-31',
  reminderMinutesBefore: 60
};

describe('pickTaskChanges', () => {
  it('should send nothing when nothing was edited', () => {
    expect(pickTaskChanges(untouched, task)).toEqual({});
  });

  it('should send only edited fields, cleared ones included', () => {
    const edited = { ...untouched, title: 'Book ryokan', dueDate: null, labels: [] };
    expect(pickTaskChanges(edited, task)).toEqual({
      title: 'Book ryokan',
      dueDate: null,
      labels: []
    });
  });
});
