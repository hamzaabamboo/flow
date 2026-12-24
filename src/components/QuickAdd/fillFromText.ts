import { api } from '../../api/client';
import type { Space } from '../../contexts/SpaceContext';
import type { Task } from '../../shared/types';
import { describeAiError } from '../../utils/ai-error';

const COMMAND_PREFIX = 'Add task: ';
export const NOT_READ = 'The text could not be read. Nothing was changed.';

export type FilledTask = Partial<
  Pick<Task, 'title' | 'description' | 'priority' | 'labels' | 'link' | 'columnId'>
> & { deadline?: string };

export class FillError extends Error {}

export async function fillFromText(text: string, space: Space): Promise<FilledTask> {
  const { data, error } = await api.api.command.post({
    command: `${COMMAND_PREFIX}${text}`,
    space
  });
  if (error) throw new FillError(describeAiError(error, NOT_READ));
  if (data?.action !== 'create_task') throw new FillError(NOT_READ);

  const filled = data.data as FilledTask;
  return { ...filled, title: filled.title?.replace(COMMAND_PREFIX, '') || text };
}
