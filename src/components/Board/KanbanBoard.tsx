import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import {
  DndContext,
  type CollisionDetection,
  type DragEndEvent,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  closestCenter,
  rectIntersection
} from '@dnd-kit/core';
import { SortableContext, arrayMove, horizontalListSortingStrategy } from '@dnd-kit/sortable';
import { useTaskActions } from '../../hooks/useTaskActions';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Text } from '../ui/text';
import * as Dialog from '../ui/styled/dialog';
import type { BoardWithColumns, Task } from '../../shared/types';
import { isColumnDone } from '../../shared/utils/taskCompletion';
import { MoveTaskDialog } from '../MoveTaskDialog';
import { TaskDialog } from './TaskDialog';
import { KanbanColumn } from './KanbanColumn';
import { buildLayout, findColumnId, orderColumns, placeTask } from './boardLayout';
import { readTaskForm } from './taskForm';
import { useBoardMutations } from './useBoardMutations';
import { Box, HStack, VStack } from 'styled-system/jsx';

interface KanbanBoardProps {
  board: BoardWithColumns;
  tasks: Task[];
  onCopySummary?: (columnId: string) => void;
}

export function KanbanBoard({ board, tasks, onCopySummary }: KanbanBoardProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [newTaskColumnId, setNewTaskColumnId] = useState<string | null>(null);
  const [isTaskDialogOpen, setIsTaskDialogOpen] = useState(false);
  const [isAddColumnDialogOpen, setIsAddColumnDialogOpen] = useState(false);
  const [newColumnName, setNewColumnName] = useState('');

  const mutations = useBoardMutations(board.id, () => setIsTaskDialogOpen(false));
  const taskActions = useTaskActions({ onSuccess: mutations.refresh });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 3 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 50, tolerance: 5 } })
  );

  const columns = orderColumns(board.columns, board.columnOrder);
  const columnIds = columns.map((column) => column.id);
  const layout = buildLayout(columns, tasks);
  const tasksById = new Map(tasks.map((task) => [task.id, task]));

  const activeTask = activeId ? tasksById.get(activeId) : undefined;
  const activeColumn = columns.find((column) => column.id === activeId);
  const overColumnId = activeTask && overId ? findColumnId(layout, overId) : undefined;

  const collisionDetection: CollisionDetection = (args) => {
    if (!columnIds.includes(String(args.active.id))) return rectIntersection(args);
    return closestCenter({
      ...args,
      droppableContainers: args.droppableContainers.filter((container) =>
        columnIds.includes(String(container.id))
      )
    });
  };

  const clearDrag = () => {
    setActiveId(null);
    setOverId(null);
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    clearDrag();
    if (!over) return;

    const draggedId = String(active.id);
    const targetId = String(over.id);

    if (columnIds.includes(draggedId)) {
      const from = columnIds.indexOf(draggedId);
      const to = columnIds.indexOf(targetId);
      if (to >= 0 && from !== to) {
        mutations.reorderColumns.mutate(arrayMove(columnIds, from, to));
      }
      return;
    }

    const draggedTop = active.rect?.current.translated?.top;
    const isBelow = draggedTop !== undefined && draggedTop > over.rect.top + over.rect.height / 2;
    const drop = placeTask(layout, draggedId, targetId, isBelow);
    const isSortedByCompletion =
      drop?.columnId === tasksById.get(draggedId)?.columnId &&
      columns.some((column) => column.id === drop?.columnId && isColumnDone(column.name));
    if (drop && !isSortedByCompletion) mutations.dropTask.mutate(drop);
  };

  const handleTaskSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const values = readTaskForm(e.currentTarget);

    if (editingTask) {
      mutations.updateTask.mutate({ taskId: editingTask.id, values });
    } else {
      mutations.createTask.mutate(values);
    }
  };

  const handleAddColumn = () => {
    const name = newColumnName.trim();
    if (!name) return;
    mutations.createColumn.mutate(name, {
      onSuccess: () => {
        setIsAddColumnDialogOpen(false);
        setNewColumnName('');
      }
    });
  };

  const openTaskDialog = (task: Task | null, columnId: string | null) => {
    setEditingTask(task);
    setNewTaskColumnId(columnId);
    setIsTaskDialogOpen(true);
  };

  return (
    <>
      <Box
        flex="1"
        maxH={{ base: 'none', md: 'calc(100vh - 120px)' }}
        overflow={{ base: 'visible', md: 'auto' }}
      >
        <Box p={{ base: '3', md: '6' }}>
          <DndContext
            sensors={sensors}
            collisionDetection={collisionDetection}
            onDragStart={({ active }) => setActiveId(String(active.id))}
            onDragOver={({ over }) => setOverId(over ? String(over.id) : null)}
            onDragEnd={handleDragEnd}
            onDragCancel={clearDrag}
          >
            <SortableContext items={columnIds} strategy={horizontalListSortingStrategy}>
              <HStack
                gap={{ base: '3', md: '4' }}
                alignItems="stretch"
                minH="full"
                overflowX={{ base: 'auto', md: 'visible' }}
                flexWrap={{ base: 'nowrap', md: 'nowrap' }}
              >
                {columns.map((column) => (
                  <KanbanColumn
                    key={column.id}
                    column={column}
                    tasks={layout[column.id].flatMap((id) => tasksById.get(id) ?? [])}
                    isDropTarget={overColumnId === column.id && activeTask?.columnId !== column.id}
                    onAddTask={() => openTaskDialog(null, column.id)}
                    onEditTask={(task) => openTaskDialog(task, null)}
                    onDeleteTask={taskActions.handleDelete}
                    onDuplicateTask={taskActions.handleDuplicate}
                    onMoveTask={(task) =>
                      taskActions.handleMove({ ...task, boardId: board.id } as Task)
                    }
                    onUpdateColumn={(updates) =>
                      mutations.updateColumn.mutate({ columnId: column.id, updates })
                    }
                    onDeleteColumn={() => mutations.deleteColumn.mutate(column.id)}
                    onCopySummary={onCopySummary}
                  />
                ))}

                <Box
                  onClick={() => setIsAddColumnDialogOpen(true)}
                  cursor="pointer"
                  display="flex"
                  justifyContent="center"
                  alignItems="center"
                  borderColor="border.default"
                  borderRadius="lg"
                  borderWidth="2px"
                  minW="300px"
                  p="4"
                  bg="bg.muted"
                  transition="all 0.2s"
                  borderStyle="dashed"
                  _hover={{ borderColor: 'colorPalette.default' }}
                >
                  <VStack gap="2">
                    <Plus width="24" height="24" />
                    <Text fontSize="sm" fontWeight="medium">
                      Add Column
                    </Text>
                  </VStack>
                </Box>
              </HStack>
            </SortableContext>

            <DragOverlay>
              {activeTask ? (
                <Box
                  borderColor="colorPalette.default"
                  borderRadius="md"
                  borderWidth="2px"
                  w="280px"
                  p="3"
                  bg="bg.default"
                  opacity={0.9}
                  boxShadow="lg"
                >
                  <Text fontSize="sm" fontWeight="medium">
                    {activeTask.title}
                  </Text>
                </Box>
              ) : activeColumn ? (
                <Box
                  borderColor="colorPalette.default"
                  borderRadius="lg"
                  borderWidth="2px"
                  w="320px"
                  p="4"
                  bg="bg.muted"
                  opacity={0.9}
                  boxShadow="xl"
                >
                  <Text fontSize="sm" fontWeight="semibold">
                    {activeColumn.name}
                  </Text>
                </Box>
              ) : null}
            </DragOverlay>
          </DndContext>
        </Box>
      </Box>

      <TaskDialog
        open={isTaskDialogOpen}
        onOpenChange={setIsTaskDialogOpen}
        task={editingTask}
        onSubmit={handleTaskSubmit}
        mode={editingTask ? 'edit' : 'create'}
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

      <Dialog.Root
        open={isAddColumnDialogOpen}
        onOpenChange={(details) => setIsAddColumnDialogOpen(details.open)}
      >
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content borderColor="border.default" maxW="400px" bg="bg.default">
            <VStack gap="4" p="6">
              <VStack gap="1">
                <Dialog.Title>Add New Column</Dialog.Title>
                <Dialog.Description>Create a new column for your board</Dialog.Description>
              </VStack>

              <Box w="full">
                <Text mb="1" fontSize="sm" fontWeight="medium">
                  Column Name
                </Text>
                <Input
                  value={newColumnName}
                  onChange={(e) => setNewColumnName(e.target.value)}
                  placeholder="Enter column name"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddColumn();
                  }}
                />
              </Box>

              <HStack gap="2" w="full" pt="2">
                <Dialog.CloseTrigger asChild>
                  <Button variant="outline" w="full">
                    Cancel
                  </Button>
                </Dialog.CloseTrigger>
                <Button
                  onClick={handleAddColumn}
                  disabled={mutations.createColumn.isPending}
                  w="full"
                >
                  Create Column
                </Button>
              </HStack>
            </VStack>
          </Dialog.Content>
        </Dialog.Positioner>
      </Dialog.Root>
    </>
  );
}

export default KanbanBoard;
