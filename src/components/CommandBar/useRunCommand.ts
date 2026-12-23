import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client';
import type { Space } from '../../contexts/SpaceContext';
import { refreshAfterCapture } from '../QuickAdd/refreshAfterCapture';

const FAILED_MESSAGE = 'Failed to execute command. Please try again';

export type CommandOutcome = { ok: true; boardId?: string } | { ok: false; error: string };

export function useRunCommand() {
  const queryClient = useQueryClient();

  return async (
    action: string,
    data: Record<string, unknown>,
    space: Space
  ): Promise<CommandOutcome> => {
    try {
      const { data: result, error } = await api.api.command.execute.post({ action, data, space });
      if (error || !result) {
        const reason = (error?.value as { error?: string } | undefined)?.error;
        return { ok: false, error: reason ?? FAILED_MESSAGE };
      }

      void refreshAfterCapture(queryClient);
      void queryClient.invalidateQueries({ queryKey: ['pomodoro'] });
      return { ok: true, boardId: 'boardId' in result ? result.boardId : undefined };
    } catch (error) {
      console.error('Command execution failed:', error);
      return { ok: false, error: FAILED_MESSAGE };
    }
  };
}
