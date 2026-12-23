import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { api } from '@/api/client';

interface ToggleTaskParams {
  taskId: string;
  completed: boolean;
  instanceDate?: string;
}

export const useToggleTask = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ taskId, completed, instanceDate }: ToggleTaskParams) => {
      const { data, error } = await api.api
        .tasks({ id: taskId })
        .patch({ completed, ...(instanceDate && { instanceDate }) });

      if (error) throw new Error('Failed to toggle task');

      return data;
    },
    onSuccess: () => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      queryClient.invalidateQueries({ queryKey: ['agenda'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (error) => {
      console.error('Failed to toggle task:', error);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  });
};
