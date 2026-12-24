import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { api } from '@/api/client';
import type { Board, Column, Space } from '@/types';
import { pickCaptureColumn } from '@/utils/captureColumn';

interface CreateTaskInput {
  title: string;
  description?: string;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  dueDate?: string;
  link?: string;
  space: Space;
  columnId?: string;
}

type BoardWithColumns = Board & { columns: Column[]; columnOrder?: string[] };

export const useCreateTask = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateTaskInput) => {
      let columnId = input.columnId;

      if (!columnId) {
        const { data, error: boardsError } = await api.api.boards.get({
          query: { space: input.space }
        });
        if (boardsError) throw new Error(`Failed to load boards: ${boardsError.status}`);

        const boards = (data ?? []) as BoardWithColumns[];
        const board = boards.find(({ columns }) => columns?.length > 0);
        if (!board) throw new Error(`Create a board in your ${input.space} space first`);

        columnId = pickCaptureColumn(board.columns, board.columnOrder)?.id;
      }

      const { data, error } = await api.api.tasks.post({
        columnId,
        title: input.title,
        description: input.description,
        priority: input.priority,
        dueDate: input.dueDate,
        link: input.link
      });

      if (error) {
        throw new Error(`Failed to create task: ${error.status}`);
      }

      return data;
    },
    onSuccess: () => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      queryClient.invalidateQueries({ queryKey: ['agenda'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['boards'] });
    },
    onError: (error) => {
      console.error('Failed to create task:', error);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  });
};
