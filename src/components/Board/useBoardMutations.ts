import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { BoardWithColumns, Column } from '../../shared/types';
import { refreshTaskViews } from '../../shared/queryKeys';
import { isColumnDone } from '../../shared/utils/taskCompletion';
import { useToaster } from '../../contexts/ToasterContext';
import { api } from '../../api/client';
import type { BoardTask } from './boardLayout';
import type { TaskFormValues } from './taskForm';

interface TaskDrop {
  columnId: string;
  taskIds: string[];
}

export function useBoardMutations(boardId: string, onSaved: () => void) {
  const queryClient = useQueryClient();
  const { toast, forgetUndo } = useToaster();
  const boardKey = ['board', boardId];
  const tasksKey = ['tasks', boardId];

  const refresh = () => {
    void refreshTaskViews(queryClient);
  };
  const showError = (error: Error) => toast?.(error.message, { type: 'error' });

  const updateCache = async (
    update: (
      board: BoardWithColumns,
      tasks: BoardTask[]
    ) => { board: BoardWithColumns; tasks: BoardTask[] }
  ) => {
    await Promise.all([
      queryClient.cancelQueries({ queryKey: boardKey }),
      queryClient.cancelQueries({ queryKey: tasksKey })
    ]);
    const board = queryClient.getQueryData<BoardWithColumns>(boardKey);
    const tasks = queryClient.getQueryData<BoardTask[]>(tasksKey);
    if (board && tasks) {
      const next = update(board, tasks);
      queryClient.setQueryData(boardKey, next.board);
      queryClient.setQueryData(tasksKey, next.tasks);
    }
    return () => {
      queryClient.setQueryData(boardKey, board);
      queryClient.setQueryData(tasksKey, tasks);
    };
  };

  const createTask = useMutation({
    mutationFn: async (values: TaskFormValues) => {
      const { data, error } = await api.api.tasks.post(values);
      if (error) throw new Error('Failed to create task');
      return data;
    },
    onSuccess: () => {
      refresh();
      onSaved();
    },
    onError: showError
  });

  const updateTask = useMutation({
    onMutate: ({ taskId }) => forgetUndo?.([taskId]),
    mutationFn: async ({ taskId, values }: { taskId: string; values: Partial<TaskFormValues> }) => {
      const { data, error } = await api.api.tasks({ id: taskId }).patch(values);
      if (error) throw new Error('Failed to update task');
      return data;
    },
    onSuccess: () => {
      refresh();
      onSaved();
    },
    onError: showError
  });

  const dropTask = useMutation({
    mutationFn: async (drop: TaskDrop) => {
      const { data, error } = await api.api.tasks.reorder.post(drop);
      if (error || !data || 'error' in data) throw new Error('Failed to move task');
      return data.completedDates;
    },
    onSuccess: (completedDates) => {
      for (const { title, instanceDate } of completedDates) {
        toast?.(`${title}: ${instanceDate} is done. The other dates stay open.`, {
          type: 'success'
        });
      }
    },
    onMutate: ({ columnId, taskIds }) => {
      const arriving = queryClient
        .getQueryData<BoardTask[]>(tasksKey)
        ?.filter((task) => taskIds.includes(task.id) && task.columnId !== columnId);
      if (arriving?.length) forgetUndo?.(arriving.map(({ id }) => id));

      return updateCache((board, tasks) => {
        const column = board.columns.find((item) => item.id === columnId);
        const completed = isColumnDone(column?.name ?? '');
        const completedAt = completed ? new Date().toISOString() : null;
        return {
          board: {
            ...board,
            columns: board.columns.map((item) =>
              item.id === columnId ? { ...item, taskOrder: taskIds } : item
            )
          },
          tasks: tasks.map((task) =>
            taskIds.includes(task.id) && task.columnId !== columnId
              ? { ...task, columnId, columnName: column?.name, completed, completedAt }
              : task
          )
        };
      });
    },
    onError: (error, _drop, rollback) => {
      rollback?.();
      showError(error);
    },
    onSettled: refresh
  });

  const reorderColumns = useMutation({
    mutationFn: async (columnOrder: string[]) => {
      const { error } = await api.api.columns.reorder.post({ boardId, columnOrder });
      if (error) throw new Error('Failed to reorder columns');
    },
    onMutate: (columnOrder) =>
      updateCache((board, tasks) => ({ board: { ...board, columnOrder }, tasks })),
    onError: (error, _order, rollback) => {
      rollback?.();
      showError(error);
    },
    onSettled: refresh
  });

  const createColumn = useMutation({
    mutationFn: async (name: string) => {
      const { error } = await api.api.columns.post({ boardId, name });
      if (error) throw new Error('Failed to create column');
    },
    onSuccess: refresh,
    onError: showError
  });

  const updateColumn = useMutation({
    mutationFn: async ({
      columnId,
      updates
    }: {
      columnId: string;
      updates: Partial<Pick<Column, 'name' | 'wipLimit'>>;
    }) => {
      const { error } = await api.api.columns({ columnId }).patch(updates);
      if (error) throw new Error('Failed to update column');
    },
    onSuccess: refresh,
    onError: showError
  });

  const deleteColumn = useMutation({
    mutationFn: async (columnId: string) => {
      const { error } = await api.api.columns({ columnId }).delete();
      if (error) throw new Error('Failed to delete column');
    },
    onSuccess: refresh,
    onError: showError
  });

  return {
    refresh,
    createTask,
    updateTask,
    dropTask,
    reorderColumns,
    createColumn,
    updateColumn,
    deleteColumn
  };
}
