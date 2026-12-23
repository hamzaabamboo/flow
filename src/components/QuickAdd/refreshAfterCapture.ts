import type { QueryClient } from '@tanstack/react-query';
import { refreshTaskViews } from '../../shared/queryKeys';

const CAPTURE_KEYS = ['inbox', 'reminders'];

export const refreshAfterCapture = (queryClient: QueryClient) =>
  Promise.all([
    refreshTaskViews(queryClient),
    ...CAPTURE_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: [key] }))
  ]);
