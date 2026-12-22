import type { Subtask } from './task';

// Calendar and Task related types shared between frontend and backend

export interface CalendarEvent {
  id: string;
  title: string;
  description?: string;
  dueDate?: string | Date;
  priority?: string;
  completed?: boolean;
  completionState?: 'active' | 'completed';
  type: 'task' | 'reminder' | 'habit' | 'external';
  space?: string;
  recurringPattern?: string;
  recurringEndDate?: string;
  parentTaskId?: string;
  columnId?: string;
  boardId?: string;
  boardName?: string;
  columnName?: string;
  labels?: string[];
  subtasks?: Subtask[];
  instanceDate?: string; // For tracking specific instances of recurring tasks
  movedFrom?: string;
  exceptionKind?: 'skip' | 'move' | 'override';
  exceptionNote?: string;
  link?: string;
  noteId?: string | null; // Linked Outline note
  // External calendar specific fields
  externalCalendarId?: string;
  externalCalendarName?: string;
  externalCalendarColor?: string; // Park UI color token
  isExternal?: boolean; // Helper flag
  isUpcoming?: boolean; // Helper flag for agenda view
  createdAt?: string;
  updatedAt?: string;
}

export interface ExtendedTask {
  id: string;
  title: string;
  description?: string;
  dueDate?: string;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  columnId: string;
  columnName: string;
  boardName: string;
  boardId: string;
  boardSpace: string;
  createdAt: string;
  updatedAt: string;
  labels?: string[];
  subtasks?: Subtask[];
  recurringPattern?: string;
  recurringEndDate?: string;
  type?: 'task' | 'reminder' | 'habit';
  space?: string;
  parentTaskId?: string;
  instanceDate?: string;
  link?: string;
}

export interface Habit {
  id: string;
  name: string;
  description?: string;
  frequency: 'daily' | 'weekly' | 'custom';
  targetDays?: number[];
  active: boolean;
  color?: string;
  reminderTime?: string;
  completedToday?: boolean;
  currentStreak?: number;
  space?: 'work' | 'personal';
  link?: string;
  checkDate?: string | Date; // For week view - the specific date this habit's completion is for
  createdAt?: string;
  updatedAt?: string;
}

export interface CalendarFeedResponse {
  feedUrl: string;
}

export interface CalendarEventsQuery {
  start: string;
  end: string;
  space?: string;
}
