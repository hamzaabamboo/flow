import type { Habit } from '../../shared/types/calendar';

export interface HabitWithStats extends Habit {
  totalCompletions?: number;
  completionRate?: number;
}

export interface HabitFormData {
  name: string;
  description: string;
  frequency: 'daily' | 'weekly';
  targetDays: number[];
  reminderTime: string;
  color: string;
  link: string;
}

export const EMPTY_HABIT_FORM: HabitFormData = {
  name: '',
  description: '',
  frequency: 'daily',
  targetDays: [],
  reminderTime: '',
  color: '#3b82f6',
  link: ''
};

export const DAYS_OF_WEEK = [
  { value: 0, label: 'Sun' },
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' }
];

export const formatDays = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;

export const habitToFormData = (habit: Habit): HabitFormData => ({
  name: habit.name,
  description: habit.description || '',
  frequency: habit.frequency === 'daily' ? 'daily' : 'weekly',
  targetDays: habit.targetDays || [],
  reminderTime: habit.reminderTime || '',
  color: habit.color || EMPTY_HABIT_FORM.color,
  link: habit.link || ''
});
