import { useMutation } from '@tanstack/react-query';
import { useSpaceStore } from '@/store/spaceStore';
import { api } from '@/api/client';

export type Priority = 'low' | 'medium' | 'high' | 'urgent';

export interface CapturedTask {
  title: string;
  description?: string;
  deadline?: string;
  priority?: Priority;
}

export interface ParsedIntent {
  action: string;
  data: Record<string, unknown>;
  description?: string;
  task?: CapturedTask;
}

const TASK_ACTIONS = new Set(['create_task', 'create_inbox_item']);

export const useParseCommand = () => {
  const currentSpace = useSpaceStore((state) => state.currentSpace);

  return useMutation({
    mutationFn: async (command: string): Promise<ParsedIntent> => {
      const { data, error } = await api.api.command.post({
        command,
        space: currentSpace
      });

      if (error) {
        throw new Error(`Failed to parse command: ${error.status}`);
      }

      const intent = data as ParsedIntent;
      return {
        ...intent,
        task: TASK_ACTIONS.has(intent.action) ? (intent.data as unknown as CapturedTask) : undefined
      };
    }
  });
};
