import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LayoutGrid } from 'lucide-react';
import { navigate } from 'vike/client/router';
import { useDialogs } from '../utils/useDialogs';
import { useToaster } from '../contexts/ToasterContext';
import { refreshTaskViews } from '../shared/queryKeys';
import type { CalendarEvent, ExtendedTask, Task } from '../shared/types';
import { api } from '../api/client';

type TaskLike = CalendarEvent | ExtendedTask | Task;

interface UseTaskActionsOptions {
  onTaskEdit?: (task: TaskLike) => void;
  onSuccess?: () => void;
}

export function useTaskActions(options: UseTaskActionsOptions = {}) {
  const queryClient = useQueryClient();
  const { confirm } = useDialogs();
  const { toast, forgetUndo } = useToaster();
  const [isMoveDialogOpen, setIsMoveDialogOpen] = useState(false);
  const [taskToMove, setTaskToMove] = useState<TaskLike | null>(null);

  const handleSaved = () => {
    void refreshTaskViews(queryClient);
    options.onSuccess?.();
  };
  const showError = (error: Error) => toast?.(error.message, { type: 'error' });

  const deleteTaskMutation = useMutation({
    onMutate: (taskId: string) => forgetUndo?.([taskId]),
    mutationFn: async (taskId: string) => {
      const { data, error } = await api.api.tasks({ id: taskId }).delete();
      if (error) throw new Error('Failed to delete task');
      return data;
    },
    onSuccess: handleSaved,
    onError: showError
  });

  const duplicateTaskMutation = useMutation({
    mutationFn: async (task: TaskLike) => {
      const { data: fullTask, error: fetchError } = await api.api.tasks({ id: task.id }).get();
      if (fetchError || !fullTask || 'error' in fullTask) {
        throw new Error('Failed to duplicate task');
      }

      const dueDate = task.dueDate ?? fullTask.dueDate;
      const { data, error } = await api.api.tasks.post({
        title: `${fullTask.title} (Copy)`,
        completed: false,
        columnId: fullTask.columnId || undefined,
        description: fullTask.description || undefined,
        priority: fullTask.priority || undefined,
        dueDate: dueDate ? new Date(dueDate).toISOString() : undefined,
        labels: fullTask.labels?.length ? fullTask.labels : undefined,
        subtasks: fullTask.subtasks?.map(({ title }) => ({ title, completed: false })),
        link: fullTask.link || undefined
      });
      if (error) throw new Error('Failed to duplicate task');
      return data;
    },
    onSuccess: handleSaved,
    onError: showError
  });

  const moveTaskMutation = useMutation({
    onMutate: ({ taskId }) => forgetUndo?.([taskId]),
    mutationFn: async ({ taskId, columnId }: { taskId: string; columnId: string }) => {
      const { data, error } = await api.api.tasks({ id: taskId }).patch({ columnId });
      if (error) throw new Error('Failed to move task');
      return data;
    },
    onSuccess: () => {
      setIsMoveDialogOpen(false);
      setTaskToMove(null);
      handleSaved();
    },
    onError: showError
  });

  const handleEdit = (task: TaskLike) => {
    options.onTaskEdit?.(task);
  };

  const handleDelete = (task: TaskLike) => {
    void (async () => {
      const confirmed = await confirm({
        title: 'Delete Task',
        description: task.recurringPattern
          ? `"${task.title}" repeats. This deletes every date and its history, and cannot be undone.`
          : 'Are you sure you want to delete this task? This action cannot be undone.',
        confirmText: task.recurringPattern ? 'Delete all dates' : 'Delete',
        variant: 'danger'
      });
      if (confirmed) {
        deleteTaskMutation.mutate(task.id);
      }
    })();
  };

  const handleDuplicate = (task: TaskLike) => {
    duplicateTaskMutation.mutate(task);
  };

  const handleMove = (task: TaskLike) => {
    setTaskToMove(task);
    setIsMoveDialogOpen(true);
  };

  const handleViewBoard = (task: TaskLike) => {
    const { boardId, columnId } = task as ExtendedTask;
    if (boardId) {
      void navigate(`/board/${boardId}${columnId ? `?column=${columnId}` : ''}`);
    }
  };

  const extraActions = [
    {
      value: 'view-board',
      label: 'View Board',
      icon: <LayoutGrid width="16" height="16" />,
      onClick: handleViewBoard
    }
  ];

  return {
    handleEdit,
    handleDelete,
    handleDuplicate,
    handleMove,
    handleViewBoard,
    extraActions,
    isMoveDialogOpen,
    setIsMoveDialogOpen,
    taskToMove,
    setTaskToMove,
    moveTaskMutation,
    isDeleting: deleteTaskMutation.isPending,
    isDuplicating: duplicateTaskMutation.isPending,
    isMoving: moveTaskMutation.isPending
  };
}
