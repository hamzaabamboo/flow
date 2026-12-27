import { useEffect, useRef } from 'react';
import { navigate } from 'vike/client/router';
import { usePageContext } from 'vike-react/usePageContext';
import { api } from '../../api/client';
import { useToaster } from '../../contexts/ToasterContext';

const replacePage = (url: string) =>
  navigate(url, { overwriteLastHistoryEntry: true, keepScrollPosition: true });

export function useLinkedTask(boardId: string, tasks: Array<{ id: string }> | undefined) {
  const linkedTaskId = usePageContext().urlParsed?.search?.task;
  const { toast } = useToaster();
  const isElsewhere = Boolean(
    linkedTaskId && tasks && !tasks.some(({ id }) => id === linkedTaskId)
  );

  const forgetLinkedTask = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('task');
    void replacePage(`${url.pathname}${url.search}`);
  };

  const followTask = useRef<(taskId: string) => Promise<void>>(undefined);
  useEffect(() => {
    followTask.current = async (taskId) => {
      const { data } = await api.api.tasks({ id: taskId }).get();
      const target = data && 'boardId' in data ? data.boardId : null;
      if (target && target !== boardId) {
        await replacePage(`/board/${target}?task=${taskId}`);
        return;
      }
      toast?.('This task is no longer there', { type: 'warning' });
      forgetLinkedTask();
    };
  });

  useEffect(() => {
    if (linkedTaskId && isElsewhere) void followTask.current?.(linkedTaskId);
  }, [linkedTaskId, isElsewhere]);

  return { linkedTaskId, forgetLinkedTask };
}
