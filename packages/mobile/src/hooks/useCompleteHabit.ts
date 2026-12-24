import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { format } from 'date-fns';
import { api } from '@/api/client';

interface CompleteHabitParams {
  habitId: string;
  date: Date;
  completed: boolean;
}

export const useCompleteHabit = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ habitId, date, completed }: CompleteHabitParams) => {
      const { data, error } = await api.api.habits({ id: habitId }).log.post({
        date: format(date, 'yyyy-MM-dd'),
        completed
      });

      if (error) {
        console.error('[useCompleteHabit] Failed to toggle habit:', error);
        throw new Error(`Failed to toggle habit: ${error.status}`);
      }

      return data;
    },
    onSuccess: () => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      queryClient.invalidateQueries({ queryKey: ['habits'] });
      queryClient.invalidateQueries({ queryKey: ['agenda'] });
    },
    onError: (error) => {
      console.error('Failed to complete habit:', error);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  });
};
