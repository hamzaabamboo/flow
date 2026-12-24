import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useAuthStore } from '@/store/authStore';
import { api } from '@/api/client';
import type { Task, Space } from '@/types';

interface UseAllTasksOptions {
  space: Space;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
}

export const useAllTasks = ({ space, priority }: UseAllTasksOptions) => {
  const router = useRouter();
  const logout = useAuthStore((state) => state.logout);

  return useQuery({
    queryKey: ['tasks', 'open', space, priority],
    queryFn: async (): Promise<Task[]> => {
      const { data, error } = await api.api.tasks.get({
        query: { space, completed: 'false', ...(priority && { priority }) }
      });

      if (error) {
        if (error.status === 401) {
          await logout();
          router.replace('/(auth)/login');
        }
        throw new Error(`Failed to fetch tasks: ${error.status}`);
      }

      return (data ?? []) as unknown as Task[];
    },
    retry: (failureCount, error) => !error.message.includes('401') && failureCount < 3
  });
};
