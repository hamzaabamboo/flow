import type { QueryClient } from '@tanstack/react-query';

export const AGENDA_CHANGE = ['agenda-change'];

export const TASK_VIEW_KEYS = ['tasks', 'allTasks', 'board', 'boards', 'calendar', 'stats'];

export const refreshTaskViews = (queryClient: QueryClient) =>
  Promise.all(TASK_VIEW_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
