import type { QueryClient } from '@tanstack/react-query';

const TASK_VIEW_KEYS = [
  'tasks',
  'allTasks',
  'all-tasks',
  'board',
  'boards',
  'calendar',
  'inbox',
  'reminders',
  'stats'
];

export const refreshTaskViews = (queryClient: QueryClient) =>
  Promise.all(TASK_VIEW_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
