import { useMutation, useQueryClient } from '@tanstack/react-query';
import type {
  AutoOrganizeRequest,
  AutoOrganizeResponse,
  AutoOrganizeSuggestion
} from '../../shared/types/autoOrganize';
export type { AutoOrganizeSuggestion };
import { api } from '../../api/client';
import { refreshTaskViews } from '../../shared/queryKeys';
import { describeAiError } from '../../utils/ai-error';

export function useAutoOrganize() {
  return useMutation<AutoOrganizeResponse, Error, AutoOrganizeRequest>({
    mutationFn: async (request) => {
      const { data, error } = await api.api.tasks['auto-organize'].post(request);

      if (error) {
        throw new Error(
          describeAiError(error, 'Failed to generate suggestions. Please try again.')
        );
      }

      return data;
    }
  });
}

function toUpdate({ details }: AutoOrganizeSuggestion): {
  columnId?: string;
  priority?: string;
  dueDate?: string;
} {
  switch (details.type) {
    case 'column_move':
      return { columnId: details.suggestedColumnId };
    case 'priority_change':
      return { priority: details.suggestedPriority };
    case 'due_date_adjust':
      return { dueDate: details.suggestedDueDate };
  }
}

export function useApplyAutoOrganize() {
  const queryClient = useQueryClient();

  return useMutation<
    { applied: number; failed: number; errors?: Array<{ taskId: string; error: string }> },
    Error,
    AutoOrganizeSuggestion[]
  >({
    mutationFn: async (suggestions) => {
      // One request per task, so two changes to the same task cannot race each other
      const updatesByTask = new Map<string, ReturnType<typeof toUpdate>>();
      for (const suggestion of suggestions) {
        const { taskId } = suggestion;
        updatesByTask.set(taskId, { ...updatesByTask.get(taskId), ...toUpdate(suggestion) });
      }

      const taskIds = [...updatesByTask.keys()];
      const results = await Promise.all(
        taskIds.map((taskId) => api.api.tasks({ id: taskId }).patch(updatesByTask.get(taskId)!))
      );
      const errors = results.flatMap(({ error }, index) =>
        error ? [{ taskId: taskIds[index], error: `Failed to update task ${taskIds[index]}` }] : []
      );

      return {
        applied: results.length - errors.length,
        failed: errors.length,
        errors: errors.length > 0 ? errors : undefined
      };
    },
    onSettled: () => refreshTaskViews(queryClient)
  });
}
