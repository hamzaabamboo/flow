import type { KeyboardEvent } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  ExternalLink,
  GripVertical,
  MoveRight,
  Ticket
} from 'lucide-react';
import { css } from 'styled-system/css';
import { Box, Flex, HStack } from 'styled-system/jsx';
import type { CalendarEvent, Column, Task } from '../../shared/types';
import { isEventTask, readableTitle } from '../../shared/utils/ownerAnswer';
import { isTaskCompleted } from '../../shared/utils/taskCompletion';
import { TaskMeta } from '../Agenda/TaskMeta';
import { TaskActionsMenu } from '../TaskActionsMenu';
import { dueAt } from '../Tasks/taskList';
import { IconButton } from '../ui/icon-button';
import { LinkifiedText } from '../ui/linkified-text';
import { Text } from '../ui/text';
import { describeDue } from './describeDue';

const CARD = '[data-task-card]';

const cardStyles = css({
  borderColor: 'border.subtle',
  borderRadius: 'l3',
  borderWidth: '1px',
  w: 'full',
  p: { base: '3', md: '2.5' },
  bg: 'bg.default',
  cursor: 'pointer',
  _hover: { borderColor: 'border.default' },
  _focusVisible: { outlineOffset: '-2px' },
  '&[data-dragging=true]': { opacity: 0.5 }
});

const dateStyles = css({
  flex: '1',
  display: 'flex',
  gap: '1.5',
  alignItems: 'center',
  minW: '0',
  color: 'fg.muted',
  fontSize: 'xs',
  fontWeight: 'medium',
  fontVariantNumeric: 'tabular-nums',
  '& svg': { flexShrink: 0 },
  '&[data-tone=late]': { color: 'red.11' },
  '&[data-tone=today]': { color: 'colorPalette.11' }
});

const controlStyles = css({
  display: 'flex',
  flexShrink: 0,
  alignItems: 'center',
  '& > button': {
    minW: { base: '11', md: '7' },
    h: { base: '11', md: '7' },
    px: '0',
    color: 'fg.muted'
  }
});

interface TaskCardProps {
  task: Task;
  column: Column;
  now: Date;
  moveTargets?: Column[];
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
  onDuplicate?: (task: Task) => void;
  onMove?: (task: Task) => void;
  onMoveToColumn?: (task: Task, columnId: string) => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

export function TaskCard({
  task,
  column,
  now,
  moveTargets = [],
  onEdit,
  onDelete,
  onDuplicate,
  onMove,
  onMoveToColumn,
  onMoveUp,
  onMoveDown
}: TaskCardProps) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id
  });

  const event: CalendarEvent = {
    ...task,
    type: 'task',
    dueDate: dueAt(task),
    columnName: column.name,
    completed: isTaskCompleted({ ...task, columnName: column.name })
  };
  const title = readableTitle(task.title);
  const due = describeDue(event, now);
  const hasMeta = Boolean(
    task.priority || task.link || task.noteId || task.labels?.length || title !== task.title
  );
  const DateIcon = isEventTask(task) ? Ticket : Calendar;

  const moveActions = [
    ...(onMoveUp
      ? [
          {
            value: 'move-up',
            label: 'Move Up',
            icon: <ArrowUp width="16" height="16" />,
            onClick: onMoveUp
          }
        ]
      : []),
    ...(onMoveDown
      ? [
          {
            value: 'move-down',
            label: 'Move Down',
            icon: <ArrowDown width="16" height="16" />,
            onClick: onMoveDown
          }
        ]
      : []),
    ...moveTargets.map((target) => ({
      value: `move-to-${target.id}`,
      label: `Move to ${target.name}`,
      icon: <MoveRight width="16" height="16" />,
      onClick: () => onMoveToColumn?.(task, target.id)
    }))
  ];

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const card = e.currentTarget;
    const focusNeighbour = (step: number) => {
      const cards = [...(card.parentElement?.querySelectorAll<HTMLElement>(CARD) ?? [])];
      cards[cards.indexOf(card) + step]?.focus();
    };
    const shortcuts: Record<string, (() => void) | undefined> = {
      ArrowDown: () => focusNeighbour(1),
      ArrowUp: () => focusNeighbour(-1),
      Enter: () => onEdit(task),
      '.': () => card.querySelector<HTMLElement>('[aria-label="Task actions"]')?.click()
    };
    const run = shortcuts[e.key];
    if (!run) return;
    e.preventDefault();
    run();
  };

  return (
    <Box
      data-task-card=""
      data-dragging={isDragging}
      role="group"
      aria-label={title}
      tabIndex={0}
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      onClick={() => onEdit(task)}
      onKeyDown={handleKeyDown}
      className={cardStyles}
    >
      <Flex
        alignItems="center"
        minH={{ base: '11', md: '7' }}
        mt={{ base: '-3', md: '-1.5' }}
        mr={{ base: '-3', md: '-1.5' }}
      >
        <Box data-tone={due.tone} className={dateStyles}>
          <DateIcon width="13" height="13" aria-hidden />
          {due.text}
        </Box>
        <Box className={controlStyles} onClick={(e) => e.stopPropagation()}>
          <Flex
            {...listeners}
            aria-hidden
            justifyContent="center"
            alignItems="center"
            w={{ base: '11', md: '6' }}
            h={{ base: '11', md: '7' }}
            color="fg.muted"
            cursor="grab"
            touchAction="none"
          >
            <GripVertical width="14" height="14" />
          </Flex>
          <TaskActionsMenu
            task={task}
            onEdit={onEdit}
            onDelete={onDelete}
            onDuplicate={onDuplicate}
            onMove={onMove}
            size="xs"
            extraActions={moveActions}
          />
        </Box>
      </Flex>

      <Text
        color="fg.default"
        fontSize={{ base: 'md', md: 'sm' }}
        fontWeight="medium"
        lineHeight="1.4"
        lineClamp="3"
        overflowWrap="anywhere"
      >
        {title}
      </Text>

      {task.description && (
        <LinkifiedText mt="1" color="fg.muted" fontSize="xs" lineClamp="1" overflowWrap="anywhere">
          {task.description}
        </LinkifiedText>
      )}

      {hasMeta && (
        <HStack gap="1.5" flexWrap="wrap" mt="1.5">
          <TaskMeta event={event} extraBadges={<></>} />
          {task.link && (
            <IconButton
              asChild
              variant="ghost"
              size="xs"
              aria-label="Open link"
              onClick={(e) => e.stopPropagation()}
              minW={{ base: '11', md: '6' }}
              h={{ base: '11', md: '6' }}
              my={{ base: '-2.5', md: '0' }}
              color="fg.muted"
            >
              <a href={task.link} target="_blank" rel="noopener noreferrer">
                <ExternalLink width="14" height="14" />
              </a>
            </IconButton>
          )}
        </HStack>
      )}
    </Box>
  );
}
