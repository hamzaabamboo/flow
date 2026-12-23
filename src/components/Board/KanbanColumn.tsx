import { useState } from 'react';
import {
  Plus,
  Trash2,
  MoreVertical,
  AlertTriangle,
  GripVertical,
  Grip,
  ExternalLink,
  FileText,
  Edit2
} from 'lucide-react';
import { SortableContext, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useDialogs } from '../../utils/useDialogs';
import { IconButton } from '../ui/icon-button';
import { Text } from '../ui/text';
import { Badge } from '../ui/badge';
import { PriorityBadge } from '../PriorityBadge';
import { dueAt } from '../Tasks/taskList';
import { LinkifiedText } from '../ui/linkified-text';
import { Countdown } from '../ui/countdown';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { TaskActionsMenu } from '../TaskActionsMenu';
import * as Menu from '../ui/styled/menu';
import * as Dialog from '../ui/styled/dialog';
import type { Task, Column } from '../../shared/types';
import { Box, VStack, HStack } from 'styled-system/jsx';
import { css } from 'styled-system/css';
import { isColumnDone, isTaskCompleted } from '../../shared/utils/taskCompletion';

const DONE_STEP = 20;

interface KanbanColumnProps {
  column: Column;
  tasks: Task[];
  isDropTarget?: boolean;
  onAddTask: () => void;
  onEditTask: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
  onDuplicateTask?: (task: Task) => void;
  onMoveTask?: (task: Task) => void;
  onUpdateColumn?: (updates: { name?: string; wipLimit?: number | null }) => void;
  onDeleteColumn?: () => void;
  onCopySummary?: (columnId: string) => void;
}

export function KanbanColumn({
  column,
  tasks,
  isDropTarget = false,
  onAddTask,
  onEditTask,
  onDeleteTask,
  onDuplicateTask,
  onMoveTask,
  onUpdateColumn,
  onDeleteColumn,
  onCopySummary
}: KanbanColumnProps) {
  const { confirm, alert } = useDialogs();
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [columnName, setColumnName] = useState(column.name);
  const [wipLimit, setWipLimit] = useState(column.wipLimit?.toString() || '');
  const [doneLimit, setDoneLimit] = useState(DONE_STEP);

  // Make the column itself sortable
  const {
    attributes: columnAttributes,
    listeners: columnListeners,
    setNodeRef: setColumnRef,
    transform: columnTransform,
    transition: columnTransition,
    isDragging: isColumnDragging
  } = useSortable({ id: column.id });

  const columnStyle = {
    transform: CSS.Transform.toString(columnTransform),
    transition: columnTransition,
    opacity: isColumnDragging ? 0.5 : 1
  };

  const isOverWipLimit = column.wipLimit && tasks.length > column.wipLimit;
  const visibleTasks = isColumnDone(column.name) ? tasks.slice(0, doneLimit) : tasks;
  const hiddenCount = tasks.length - visibleTasks.length;

  const openEditDialog = () => {
    setColumnName(column.name);
    setWipLimit(column.wipLimit?.toString() || '');
    setIsEditDialogOpen(true);
  };

  const handleSaveColumn = () => {
    const name = columnName.trim();
    const limit = Number.parseInt(wipLimit, 10) || null;
    const updates = {
      ...(name && name !== column.name && { name }),
      ...(limit !== (column.wipLimit ?? null) && { wipLimit: limit })
    };

    if (Object.keys(updates).length > 0) onUpdateColumn?.(updates);
    setIsEditDialogOpen(false);
  };

  const handleDeleteColumn = () => {
    void (async () => {
      if (tasks.length > 0) {
        await alert({
          title: 'Cannot Delete Column',
          description: 'Cannot delete column with tasks. Please move or delete all tasks first.',
          variant: 'danger'
        });
        return;
      }
      if (onDeleteColumn) {
        const confirmed = await confirm({
          title: 'Delete Column',
          description: `Are you sure you want to delete column "${column.name}"? This action cannot be undone.`,
          confirmText: 'Delete',
          variant: 'danger'
        });
        if (confirmed) {
          onDeleteColumn();
        }
      }
    })();
  };

  const columnDragStyles = css({
    borderColor: 'transparent',
    boxShadow: 'none',
    '&[data-dragging=true]': {
      borderColor: 'colorPalette.default',
      boxShadow: 'lg'
    },
    '&[data-drop-target=true]': {
      borderColor: 'colorPalette.default'
    }
  });

  return (
    <>
      <Box
        className={columnDragStyles}
        data-dragging={isColumnDragging}
        data-drop-target={isDropTarget}
        ref={setColumnRef}
        style={columnStyle}
        display="flex"
        flexDirection="column"
        borderRadius="lg"
        borderWidth="2px"
        minW={{ base: '280px', md: '320px' }}
        maxW={{ base: '280px', md: '320px' }}
        maxH={{ base: 'none', md: 'calc(100vh - 200px)' }}
        p={{ base: '3', md: '4' }}
        bg="bg.muted"
      >
        <HStack flexShrink={0} justifyContent="space-between" mb="4">
          <HStack flex="1" gap="2">
            {/* Drag handle for column */}
            <Box
              {...columnAttributes}
              {...columnListeners}
              cursor="grab"
              color="fg.muted"
              touchAction="none"
              transition="color 0.2s"
              _hover={{ color: 'fg.default' }}
            >
              <Grip width="16" height="16" />
            </Box>
            <Text color="fg.default" fontSize="sm" fontWeight="semibold">
              {column.name} ({tasks.length}
              {column.wipLimit ? `/${column.wipLimit}` : ''})
            </Text>
            {isOverWipLimit && (
              <Badge size="sm" colorPalette="red">
                <AlertTriangle width="12" height="12" />
                Over WIP
              </Badge>
            )}
          </HStack>
          <HStack gap="1">
            <IconButton variant="ghost" size="sm" onClick={onAddTask} aria-label="Add task">
              <Plus width="16" height="16" />
            </IconButton>
            <Menu.Root>
              <Menu.Trigger asChild>
                <IconButton variant="ghost" size="sm" aria-label="Column options">
                  <MoreVertical width="16" height="16" />
                </IconButton>
              </Menu.Trigger>
              <Menu.Positioner>
                <Menu.Content>
                  <Menu.ItemGroup>
                    {onCopySummary && (
                      <>
                        <Menu.Item value="copy-summary" asChild>
                          <HStack onClick={() => onCopySummary(column.id)} gap="2">
                            <FileText width="16" height="16" />
                            <Menu.ItemText>Copy Summary</Menu.ItemText>
                          </HStack>
                        </Menu.Item>
                        <Menu.Separator />
                      </>
                    )}
                    <Menu.Item value="edit" asChild>
                      <HStack onClick={openEditDialog} gap="2">
                        <Edit2 width="16" height="16" />
                        <Menu.ItemText>Edit Column</Menu.ItemText>
                      </HStack>
                    </Menu.Item>
                    <Menu.Item value="delete" asChild>
                      <HStack onClick={handleDeleteColumn} gap="2" color="red.default">
                        <Trash2 width="16" height="16" />
                        <Menu.ItemText>Delete Column</Menu.ItemText>
                      </HStack>
                    </Menu.Item>
                  </Menu.ItemGroup>
                </Menu.Content>
              </Menu.Positioner>
            </Menu.Root>
          </HStack>
        </HStack>

        <Box flex="1" overflowX="hidden" overflowY="auto">
          <SortableContext
            items={visibleTasks.map((t) => t.id)}
            strategy={verticalListSortingStrategy}
          >
            <VStack gap="2" minH="200px" pb="2">
              {visibleTasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  column={column}
                  onEdit={onEditTask}
                  onDelete={onDeleteTask}
                  onDuplicate={onDuplicateTask}
                  onMove={onMoveTask}
                />
              ))}
              {hiddenCount > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  w="full"
                  onClick={() => setDoneLimit(doneLimit + DONE_STEP)}
                >
                  Show {Math.min(DONE_STEP, hiddenCount)} older
                </Button>
              )}
            </VStack>
          </SortableContext>
        </Box>
      </Box>

      <Dialog.Root
        open={isEditDialogOpen}
        onOpenChange={(details) => setIsEditDialogOpen(details.open)}
      >
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content
            borderColor="border.default"
            maxW={{ base: 'calc(100vw - 2rem)', md: '400px' }}
            maxH={{ base: 'calc(100vh - 2rem)', md: '90vh' }}
            bg="bg.default"
            overflowY="auto"
          >
            <VStack gap="4" p="6">
              <VStack gap="1">
                <Dialog.Title>Edit Column</Dialog.Title>
                <Dialog.Description>Update column name and settings</Dialog.Description>
              </VStack>

              <VStack gap="4" w="full">
                <Box w="full">
                  <Text mb="1" fontSize="sm" fontWeight="medium">
                    Column Name
                  </Text>
                  <Input
                    value={columnName}
                    onChange={(e) => setColumnName(e.target.value)}
                    placeholder="Enter column name"
                  />
                </Box>

                <Box w="full">
                  <Text mb="1" fontSize="sm" fontWeight="medium">
                    WIP Limit (optional)
                  </Text>
                  <Input
                    type="number"
                    value={wipLimit}
                    onChange={(e) => setWipLimit(e.target.value)}
                    placeholder="Leave empty for no limit"
                    min="0"
                  />
                  <Text mt="1" color="fg.muted" fontSize="xs">
                    Limit the number of tasks in this column
                  </Text>
                </Box>
              </VStack>

              <HStack gap="3" justifyContent="flex-end" w="full" pt="2">
                <Dialog.CloseTrigger asChild>
                  <Button variant="outline">Cancel</Button>
                </Dialog.CloseTrigger>
                <Button onClick={handleSaveColumn}>Save Changes</Button>
              </HStack>
            </VStack>
          </Dialog.Content>
        </Dialog.Positioner>
      </Dialog.Root>
    </>
  );
}

interface TaskCardProps {
  task: Task;
  column: Column;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
  onDuplicate?: (task: Task) => void;
  onMove?: (task: Task) => void;
}

function TaskCard({ task, onEdit, onDelete, onDuplicate, onMove, column }: TaskCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id
  });

  const dueDate = dueAt(task);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1
  };

  return (
    <Box
      data-priority={task.priority || 'none'}
      ref={setNodeRef}
      style={style}
      {...attributes}
      onClick={() => onEdit(task)}
      cursor="pointer"
      position="relative"
      borderColor="border.default"
      borderLeftWidth="4px"
      borderLeftColor="colorPalette.default"
      borderRadius="lg"
      borderWidth="1px"
      w="full"
      p="3"
      bg="bg.default"
      shadow="xs"
      transition="all 0.2s"
      _hover={{ borderColor: 'border.emphasized', boxShadow: 'sm' }}
    >
      <HStack gap="2" alignItems="start" mb="2">
        <Box
          {...listeners}
          cursor="grab"
          flexShrink={0}
          mt="0.5"
          color="fg.muted"
          touchAction="none"
        >
          <GripVertical width="16" height="16" />
        </Box>
        <VStack flex="1" gap="2" alignItems="stretch">
          <HStack gap="2" alignItems="center" flexWrap="wrap">
            <Text color="fg.default" fontSize="sm" fontWeight="medium" lineHeight="1.4">
              {task.title}
            </Text>
            {task.link && (
              <IconButton
                asChild
                variant="ghost"
                size="xs"
                aria-label="Open link"
                onClick={(e) => e.stopPropagation()}
                colorPalette="gray"
              >
                <a href={task.link} target="_blank" rel="noopener noreferrer">
                  <ExternalLink width="14" height="14" />
                </a>
              </IconButton>
            )}
            {task.priority && <PriorityBadge priority={task.priority} size="sm" />}
          </HStack>

          {task.description && (
            <LinkifiedText
              color="fg.muted"
              fontSize="xs"
              lineHeight="1.3"
              textOverflow="ellipsis"
              overflow="hidden"
              css={{
                //@ts-expect-error custom type
                WebkitBoxOrient: 'vertical' as const,
                display: '-webkit-box',
                WebkitLineClamp: '2'
              }}
            >
              {task.description}
            </LinkifiedText>
          )}

          <HStack gap="2" flexWrap="wrap">
            {dueDate && !isTaskCompleted({ ...task, columnName: column?.name }) && (
              <Countdown targetDate={dueDate} size="sm" />
            )}
          </HStack>
        </VStack>
        <TaskActionsMenu
          task={task}
          onEdit={onEdit}
          onDelete={onDelete}
          onDuplicate={onDuplicate}
          onMove={onMove}
          size="xs"
        />
      </HStack>
    </Box>
  );
}

export default KanbanColumn;
