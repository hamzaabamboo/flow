import React, { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import {
  DndContext,
  type DragEndEvent,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors
} from '@dnd-kit/core';
import { SortableContext, arrayMove, horizontalListSortingStrategy } from '@dnd-kit/sortable';
import { useTaskActions } from '../../hooks/useTaskActions';
import { useQueryState } from '../../hooks/useQueryState';
import type { BoardWithColumns, Task } from '../../shared/types';
import { pickCaptureColumn } from '../../shared/utils/captureColumn';
import { readableTitle } from '../../shared/utils/ownerAnswer';
import { isColumnDone } from '../../shared/utils/taskCompletion';
import { MoveTaskDialog } from '../MoveTaskDialog';
import { Button } from '../ui/button';
import { IconButton } from '../ui/icon-button';
import { ColumnDialog } from './ColumnDialog';
import { ColumnTabs } from './ColumnTabs';
import { TaskDialog } from './TaskDialog';
import { KanbanColumn } from './KanbanColumn';
import { createBoardCollision } from './boardCollision';
import { buildLayout, findColumnId, orderColumns, placeTask } from './boardLayout';
import { pickTaskChanges, readTaskForm } from './taskForm';
import { useBoardMutations } from './useBoardMutations';
import { useNow } from './useNow';
import { Box, Flex, HStack } from 'styled-system/jsx';

const AUTO_SCROLL = { threshold: { x: 0.08, y: 0.15 } };

interface KanbanBoardProps {
  board: BoardWithColumns;
  tasks: Task[];
  onCopySummary?: (columnId: string) => void;
  linkedTaskId?: string;
  onLinkedTaskOpened?: () => void;
}

export function KanbanBoard({
  board,
  tasks,
  onCopySummary,
  linkedTaskId,
  onLinkedTaskOpened
}: KanbanBoardProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [newTaskColumnId, setNewTaskColumnId] = useState<string | null>(null);
  const [isTaskDialogOpen, setIsTaskDialogOpen] = useState(false);
  const [isAddColumnDialogOpen, setIsAddColumnDialogOpen] = useState(false);
  const now = useNow();

  const mutations = useBoardMutations(board.id, () => setIsTaskDialogOpen(false));
  const taskActions = useTaskActions({ onSuccess: mutations.refresh });

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 3 } }));

  const columns = orderColumns(board.columns, board.columnOrder);
  const columnIds = columns.map((column) => column.id);
  const layout = buildLayout(columns, tasks);
  const tasksById = new Map(tasks.map((task) => [task.id, task]));

  const activeTask = activeId ? tasksById.get(activeId) : undefined;
  const activeColumn = columns.find((column) => column.id === activeId);
  const overColumnId = activeTask && overId ? findColumnId(layout, overId) : undefined;

  const defaultColumnId = pickCaptureColumn(columns)?.id ?? '';
  const [chosenColumnId, setChosenColumnId] = useQueryState<string>('column', defaultColumnId);
  const selectedColumnId = columnIds.includes(chosenColumnId) ? chosenColumnId : defaultColumnId;

  const clearDrag = () => {
    setActiveId(null);
    setOverId(null);
  };

  const moveTask = (taskId: string, targetId: string, isBelow = false) => {
    const drop = placeTask(layout, taskId, targetId, isBelow);
    const isSortedByCompletion =
      drop?.columnId === tasksById.get(taskId)?.columnId &&
      columns.some((column) => column.id === drop?.columnId && isColumnDone(column.name));
    if (drop && !isSortedByCompletion) mutations.dropTask.mutate(drop);
  };

  const moveColumn = (from: number, to: number) =>
    mutations.reorderColumns.mutate(arrayMove(columnIds, from, to));

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    clearDrag();
    if (!over) return;

    const draggedId = String(active.id);
    const targetId = String(over.id);

    if (columnIds.includes(draggedId)) {
      const from = columnIds.indexOf(draggedId);
      const to = columnIds.indexOf(targetId);
      if (to >= 0 && from !== to) moveColumn(from, to);
      return;
    }

    const dragged = active.rect?.current.translated;
    const isBelow = Boolean(
      dragged && dragged.top + dragged.height / 2 > over.rect.top + over.rect.height / 2
    );
    moveTask(draggedId, targetId, isBelow);
  };

  const handleTaskSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const values = readTaskForm(e.currentTarget);

    if (editingTask) {
      mutations.updateTask.mutate({
        taskId: editingTask.id,
        values: pickTaskChanges(values, editingTask)
      });
    } else {
      mutations.createTask.mutate(values);
    }
  };

  const openTaskDialog = (task: Task | null, columnId: string | null) => {
    setEditingTask(task);
    setNewTaskColumnId(columnId);
    setIsTaskDialogOpen(true);
  };

  const openLinkedTask = useRef<(taskId: string) => void>(undefined);
  useEffect(() => {
    openLinkedTask.current = (taskId) => {
      const task = tasksById.get(taskId);
      if (!task) return;
      setChosenColumnId(task.columnId);
      openTaskDialog(task, null);
      onLinkedTaskOpened?.();
    };
  });

  const isLinkedTaskLoaded = Boolean(linkedTaskId && tasksById.has(linkedTaskId));
  useEffect(() => {
    if (linkedTaskId && isLinkedTaskLoaded) openLinkedTask.current?.(linkedTaskId);
  }, [linkedTaskId, isLinkedTaskLoaded]);

  return (
    <>
      <HStack gap="0" borderColor="border.subtle" borderBottomWidth="1px" hideFrom="md">
        <ColumnTabs
          columns={columns}
          layout={layout}
          selectedId={selectedColumnId}
          onSelect={setChosenColumnId}
        />
        <IconButton
          variant="ghost"
          aria-label="Add Column"
          onClick={() => setIsAddColumnDialogOpen(true)}
          minW="11"
          h="11"
          color="fg.muted"
        >
          <Plus width="16" height="16" />
        </IconButton>
      </HStack>

      <DndContext
        sensors={sensors}
        autoScroll={AUTO_SCROLL}
        collisionDetection={createBoardCollision(layout)}
        onDragStart={({ active }) => setActiveId(String(active.id))}
        onDragOver={({ over }) => setOverId(over ? String(over.id) : null)}
        onDragEnd={handleDragEnd}
        onDragCancel={clearDrag}
      >
        <SortableContext items={columnIds} strategy={horizontalListSortingStrategy}>
          <Flex
            position="relative"
            flex={{ base: 'none', md: '1' }}
            gap="3.5"
            alignItems="flex-start"
            minH="0"
            overflow={{ base: 'visible', md: 'auto' }}
          >
            {columns.map((column, index) => (
              <KanbanColumn
                key={column.id}
                column={column}
                tasks={layout[column.id].flatMap((id) => tasksById.get(id) ?? [])}
                now={now}
                moveTargets={columns.filter(({ id }) => id !== column.id)}
                isSelected={column.id === selectedColumnId}
                isDropTarget={overColumnId === column.id && activeTask?.columnId !== column.id}
                onAddTask={() => openTaskDialog(null, column.id)}
                onEditTask={(task) => openTaskDialog(task, null)}
                onDeleteTask={taskActions.handleDelete}
                onDuplicateTask={taskActions.handleDuplicate}
                onMoveTask={(task) =>
                  taskActions.handleMove({ ...task, boardId: board.id } as Task)
                }
                onMoveTaskToColumn={(task, columnId) => moveTask(task.id, columnId)}
                onReorderTask={(task, neighbourId) => moveTask(task.id, neighbourId)}
                onUpdateColumn={(updates) =>
                  mutations.updateColumn.mutate({ columnId: column.id, updates })
                }
                onDeleteColumn={() => mutations.deleteColumn.mutate(column.id)}
                onMoveLeft={index > 0 ? () => moveColumn(index, index - 1) : undefined}
                onMoveRight={
                  index < columns.length - 1 ? () => moveColumn(index, index + 1) : undefined
                }
                onCopySummary={onCopySummary}
              />
            ))}

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsAddColumnDialogOpen(true)}
              flexShrink="0"
              borderColor="border.default"
              borderStyle="dashed"
              borderWidth="1px"
              h="12"
              color="fg.muted"
              fontWeight="medium"
              hideBelow="md"
            >
              <Plus width="16" height="16" />
              Add Column
            </Button>
          </Flex>
        </SortableContext>

        <DragOverlay>
          {(activeTask || activeColumn) && (
            <Box
              data-is-card={Boolean(activeTask)}
              borderColor="colorPalette.default"
              borderRadius="l3"
              borderWidth="1px"
              p="3"
              fontSize="sm"
              fontWeight="medium"
              bg="bg.default"
              boxShadow="lg"
              css={{ '&[data-is-card=true]': { h: 'full' } }}
            >
              {activeTask ? readableTitle(activeTask.title) : activeColumn?.name}
            </Box>
          )}
        </DragOverlay>
      </DndContext>

      <TaskDialog
        open={isTaskDialogOpen}
        onOpenChange={setIsTaskDialogOpen}
        task={editingTask}
        onSubmit={handleTaskSubmit}
        mode={editingTask ? 'edit' : 'create'}
        isSaving={mutations.createTask.isPending || mutations.updateTask.isPending}
        defaultColumnId={newTaskColumnId || undefined}
        columns={columns}
      />

      <MoveTaskDialog
        open={taskActions.isMoveDialogOpen}
        onOpenChange={taskActions.setIsMoveDialogOpen}
        task={taskActions.taskToMove}
        onMove={(taskId, columnId) => taskActions.moveTaskMutation.mutate({ taskId, columnId })}
        isMoving={taskActions.isMoving}
        space={board.space}
      />

      <ColumnDialog
        open={isAddColumnDialogOpen}
        onOpenChange={setIsAddColumnDialogOpen}
        onSubmit={({ name }) => {
          if (!name) return;
          mutations.createColumn.mutate(name, {
            onSuccess: () => setIsAddColumnDialogOpen(false)
          });
        }}
        isSaving={mutations.createColumn.isPending}
      />
    </>
  );
}

export default KanbanBoard;
