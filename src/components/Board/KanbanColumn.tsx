import { useState } from 'react';
import { SortableContext, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Edit2,
  FileText,
  GripVertical,
  MoreVertical,
  Plus,
  Trash2
} from 'lucide-react';
import { css } from 'styled-system/css';
import { Box, Flex, HStack, VStack } from 'styled-system/jsx';
import type { Task, Column } from '../../shared/types';
import { isColumnDone } from '../../shared/utils/taskCompletion';
import { useDialogs } from '../../utils/useDialogs';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Heading } from '../ui/heading';
import { IconButton } from '../ui/icon-button';
import * as Menu from '../ui/styled/menu';
import { Text } from '../ui/text';
import { ColumnDialog, type ColumnValues } from './ColumnDialog';
import { columnElementId, describeCount } from './ColumnTabs';
import { TaskCard } from './TaskCard';

const DONE_STEP = 20;

const columnStyles = css({
  display: { base: 'none', md: 'flex' },
  flex: { base: 'auto', md: '1 0 260px' },
  flexDirection: 'column',
  borderColor: 'transparent',
  borderRadius: 'l3',
  borderWidth: { base: '0', md: '1px' },
  minW: { base: '0', md: '260px' },
  w: { base: 'full', md: 'auto' },
  p: { base: '0', md: '2' },
  bg: { base: 'transparent', md: 'bg.muted' },
  '&[data-selected=true]': { display: 'flex' },
  '&[data-dragging=true]': { opacity: 0.5 },
  '&[data-drop-target=true]': { borderColor: 'colorPalette.default' }
});

const addButtonStyles = css({
  flex: { base: '1', md: 'none' },
  borderColor: 'border.default',
  borderStyle: 'dashed',
  borderWidth: { base: '1px', md: '0' },
  minW: { base: '0', md: '8' },
  h: { base: '11', md: '8' },
  px: '0',
  color: 'fg.muted',
  fontWeight: 'medium'
});

interface KanbanColumnProps {
  column: Column;
  tasks: Task[];
  now: Date;
  moveTargets?: Column[];
  isSelected?: boolean;
  isDropTarget?: boolean;
  onAddTask: () => void;
  onEditTask: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
  onDuplicateTask?: (task: Task) => void;
  onMoveTask?: (task: Task) => void;
  onMoveTaskToColumn?: (task: Task, columnId: string) => void;
  onReorderTask?: (task: Task, neighbourId: string) => void;
  onUpdateColumn?: (updates: Partial<ColumnValues>) => void;
  onDeleteColumn?: () => void;
  onMoveLeft?: () => void;
  onMoveRight?: () => void;
  onCopySummary?: (columnId: string) => void;
}

export function KanbanColumn({
  column,
  tasks,
  now,
  moveTargets,
  isSelected = false,
  isDropTarget = false,
  onAddTask,
  onEditTask,
  onDeleteTask,
  onDuplicateTask,
  onMoveTask,
  onMoveTaskToColumn,
  onReorderTask,
  onUpdateColumn,
  onDeleteColumn,
  onMoveLeft,
  onMoveRight,
  onCopySummary
}: KanbanColumnProps) {
  const { confirm, alert } = useDialogs();
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [doneLimit, setDoneLimit] = useState(DONE_STEP);
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: column.id
  });

  const isOverWipLimit = Boolean(column.wipLimit && tasks.length > column.wipLimit);
  const isSortedByCompletion = isColumnDone(column.name);
  const visibleTasks = isSortedByCompletion ? tasks.slice(0, doneLimit) : tasks;
  const hiddenCount = tasks.length - visibleTasks.length;

  const swapWith = (task: Task, neighbour?: Task) =>
    onReorderTask && neighbour && !isSortedByCompletion
      ? () => onReorderTask(task, neighbour.id)
      : undefined;

  const handleSaveColumn = ({ name, wipLimit }: ColumnValues) => {
    const updates = {
      ...(name && name !== column.name && { name }),
      ...(wipLimit !== (column.wipLimit ?? null) && { wipLimit })
    };

    if (Object.keys(updates).length > 0) onUpdateColumn?.(updates);
    setIsEditDialogOpen(false);
  };

  const handleDeleteColumn = async () => {
    if (tasks.length > 0) {
      await alert({
        title: 'Cannot Delete Column',
        description: 'Cannot delete column with tasks. Please move or delete all tasks first.',
        variant: 'danger'
      });
      return;
    }
    const confirmed = await confirm({
      title: 'Delete Column',
      description: `Are you sure you want to delete column "${column.name}"? This action cannot be undone.`,
      confirmText: 'Delete',
      variant: 'danger'
    });
    if (confirmed) onDeleteColumn?.();
  };

  return (
    <Box
      as="section"
      id={columnElementId(column.id)}
      aria-label={column.name}
      data-selected={isSelected}
      data-dragging={isDragging}
      data-drop-target={isDropTarget}
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={columnStyles}
    >
      <HStack
        zIndex="1"
        position={{ base: 'static', md: 'sticky' }}
        top="0"
        gap="1"
        mb={{ base: '2.5', md: '1' }}
        bg={{ base: 'transparent', md: 'bg.muted' }}
      >
        <Flex
          {...listeners}
          aria-hidden
          justifyContent="center"
          alignItems="center"
          w="6"
          h="8"
          color="fg.muted"
          cursor="grab"
          touchAction="none"
          hideBelow="md"
        >
          <GripVertical width="14" height="14" />
        </Flex>
        <HStack flex="1" gap="1.5" minW="0" hideBelow="md">
          <Heading
            as="h2"
            textOverflow="ellipsis"
            fontSize="sm"
            fontWeight="semibold"
            whiteSpace="nowrap"
            overflow="hidden"
          >
            {column.name}
          </Heading>
          <Text color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums">
            {describeCount(tasks.length, column.wipLimit)}
          </Text>
        </HStack>
        {isOverWipLimit && (
          <Badge size="sm" flexShrink="0">
            <AlertTriangle />
            Over WIP
          </Badge>
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={onAddTask}
          aria-label={`Add task to ${column.name}`}
          className={addButtonStyles}
        >
          <Plus width="16" height="16" />
          <Box as="span" hideFrom="md">
            Add task
          </Box>
        </Button>
        <Menu.Root lazyMount unmountOnExit>
          <Menu.Trigger asChild>
            <IconButton
              variant="ghost"
              size="sm"
              aria-label="Column options"
              minW={{ base: '11', md: '8' }}
              h={{ base: '11', md: '8' }}
              px="0"
              color="fg.muted"
            >
              <MoreVertical width="16" height="16" />
            </IconButton>
          </Menu.Trigger>
          <Menu.Positioner>
            <Menu.Content>
              <Menu.ItemGroup>
                {onCopySummary && (
                  <>
                    <Menu.Item value="copy-summary" onClick={() => onCopySummary(column.id)}>
                      <HStack gap="2">
                        <FileText width="16" height="16" />
                        Copy Summary
                      </HStack>
                    </Menu.Item>
                    <Menu.Separator />
                  </>
                )}
                {onMoveLeft && (
                  <Menu.Item value="move-left" onClick={onMoveLeft}>
                    <HStack gap="2">
                      <ArrowLeft width="16" height="16" />
                      Move Column Left
                    </HStack>
                  </Menu.Item>
                )}
                {onMoveRight && (
                  <Menu.Item value="move-right" onClick={onMoveRight}>
                    <HStack gap="2">
                      <ArrowRight width="16" height="16" />
                      Move Column Right
                    </HStack>
                  </Menu.Item>
                )}
                <Menu.Item value="edit" onClick={() => setIsEditDialogOpen(true)}>
                  <HStack gap="2">
                    <Edit2 width="16" height="16" />
                    Edit Column
                  </HStack>
                </Menu.Item>
                <Menu.Item value="delete" onClick={() => void handleDeleteColumn()} color="red.11">
                  <HStack gap="2">
                    <Trash2 width="16" height="16" />
                    Delete Column
                  </HStack>
                </Menu.Item>
              </Menu.ItemGroup>
            </Menu.Content>
          </Menu.Positioner>
        </Menu.Root>
      </HStack>

      <SortableContext items={visibleTasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <VStack gap={{ base: '2.5', md: '2' }}>
          {visibleTasks.map((task, index) => (
            <TaskCard
              key={task.id}
              task={task}
              column={column}
              now={now}
              moveTargets={moveTargets}
              onEdit={onEditTask}
              onDelete={onDeleteTask}
              onDuplicate={onDuplicateTask}
              onMove={onMoveTask}
              onMoveToColumn={onMoveTaskToColumn}
              onMoveUp={swapWith(task, visibleTasks[index - 1])}
              onMoveDown={swapWith(task, visibleTasks[index + 1])}
            />
          ))}
          {tasks.length === 0 && (
            <Text py="6" color="fg.muted" fontSize="sm">
              No tasks
            </Text>
          )}
          {hiddenCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              w="full"
              h={{ base: '11', md: '8' }}
              onClick={() => setDoneLimit(doneLimit + DONE_STEP)}
            >
              Show {Math.min(DONE_STEP, hiddenCount)} older
            </Button>
          )}
        </VStack>
      </SortableContext>

      <ColumnDialog
        open={isEditDialogOpen}
        onOpenChange={setIsEditDialogOpen}
        onSubmit={handleSaveColumn}
        column={column}
      />
    </Box>
  );
}

export default KanbanColumn;
