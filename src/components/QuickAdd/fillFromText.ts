import { api } from '../../api/client';
import type { Space } from '../../contexts/SpaceContext';
import type { Task } from '../../shared/types';

const COMMAND_PREFIX = 'Add task: ';

export type FilledTask = Partial<
  Pick<Task, 'title' | 'description' | 'priority' | 'labels' | 'link' | 'columnId'>
> & { deadline?: string };

export async function fillFromText(text: string, space: Space): Promise<FilledTask | null> {
  const { data, error } = await api.api.command.post({
    command: `${COMMAND_PREFIX}${text}`,
    space
  });
  if (error || data?.action !== 'create_task') return null;

  const filled = data.data as FilledTask;
  return { ...filled, title: filled.title?.replace(COMMAND_PREFIX, '') || text };
}
