import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSpace, type Space } from '../contexts/SpaceContext';
import { Button } from './ui/button';
import { VStack, HStack } from 'styled-system/jsx';
import * as Dialog from './ui/styled/dialog';
import type { Column, CalendarEvent, ExtendedTask, Task } from '@hamflow/shared';
import { api } from '../api/client';
import { TaskLocationFields } from './Board/TaskLocationFields';
import { SectionLoadError } from './Settings/SectionNote';

interface MoveTaskDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task: CalendarEvent | ExtendedTask | Task | null;
  onMove: (taskId: string, columnId: string) => void;
  isMoving?: boolean;
  space?: Space;
}

export function MoveTaskDialog({
  open,
  onOpenChange,
  task,
  onMove,
  isMoving,
  space
}: MoveTaskDialogProps) {
  const { currentSpace } = useSpace();
  const boardSpace = space ?? currentSpace;
  const [location, setLocation] = useState({ boardId: '', columnId: '' });

  // Fetch boards for move options
  const {
    data: boards = [],
    isLoadingError,
    refetch
  } = useQuery<Array<{ id: string; name: string; columns: Column[] }>>({
    queryKey: ['boards', boardSpace],
    queryFn: async () => {
      const { data, error } = await api.api.boards.get({ query: { space: boardSpace } });
      if (error) throw new Error('Failed to fetch boards');
      return data as unknown as Array<{ id: string; name: string; columns: Column[] }>;
    }
  });

  useEffect(() => {
    if (open && task && 'boardId' in task && task.boardId) {
      setLocation({
        boardId: task.boardId,
        columnId: ('columnId' in task && task.columnId) || ''
      });
    }
  }, [open, task]);

  const handleMove = () => {
    if (task && location.columnId) {
      onMove(task.id, location.columnId);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={(details) => onOpenChange(details.open)}>
      <Dialog.Backdrop />
      <Dialog.Positioner>
        <Dialog.Content maxW="500px">
          <VStack gap="6" alignItems="stretch" p="6">
            <VStack gap="1" alignItems="stretch">
              <Dialog.Title>Move Task</Dialog.Title>
              <Dialog.Description>
                Move "{task?.title}" to a different board or column
              </Dialog.Description>
            </VStack>

            <VStack gap="4" alignItems="stretch">
              {isLoadingError && (
                <SectionLoadError
                  message="Could not load your boards."
                  onRetry={() => void refetch()}
                  px="0"
                />
              )}
              <TaskLocationFields
                boards={boards}
                columns={boards.find((board) => board.id === location.boardId)?.columns ?? []}
                boardId={location.boardId}
                columnId={location.columnId}
                onChange={setLocation}
              />
            </VStack>

            <HStack gap="3" justifyContent="flex-end">
              <Dialog.CloseTrigger asChild>
                <Button variant="outline">Cancel</Button>
              </Dialog.CloseTrigger>
              <Button
                variant="solid"
                onClick={handleMove}
                disabled={!location.columnId || isMoving}
                loading={isMoving}
              >
                Move Task
              </Button>
            </HStack>
          </VStack>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}
