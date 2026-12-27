import {
  ArrowRight,
  Calendar,
  CalendarCheck,
  CalendarPlus,
  CalendarX,
  Copy,
  ExternalLink
} from 'lucide-react';
import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { format } from 'date-fns';
import { css } from 'styled-system/css';
import { Box, Flex } from 'styled-system/jsx';
import type { CalendarEvent } from '../../shared/types/calendar';
import { isDeclined, readableTitle } from '../../shared/utils/ownerAnswer';
import { isTaskCompleted } from '../../shared/utils/taskCompletion';
import { shiftDateKey, toJstDateKey } from '../../shared/utils/timezone';
import { TaskActionsMenu } from '../TaskActionsMenu';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/checkbox';
import { Countdown } from '../ui/countdown';
import { IconButton } from '../ui/icon-button';
import { LinkifiedText } from '../ui/linkified-text';
import { Text } from '../ui/text';
import { CarryOverControls } from './CarryOverControls';
import {
  canCarryOver,
  eventDateKey,
  formatEventTime,
  isExternalEvent,
  isPastDue,
  isSeriesInstance,
  toLocalDate,
  type TaskAction
} from './agendaEvents';
import { TaskMeta } from './TaskMeta';

interface TaskItemProps {
  event: CalendarEvent;
  onToggleComplete: () => void;
  onTaskClick: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
  onMove?: () => void;
  onSkip?: () => void;
  extraBadges?: ReactNode;
  extraActions?: TaskAction[];
  onCarryOver?: (dateKey: string) => void;
  onCreateCopy?: () => void;
  onListedDay?: boolean;
  isNext?: boolean;
  dragHandle?: ReactNode;
}

const ROW = '[data-task-row]';

const focusNeighbour = (row: HTMLElement, step: number) => {
  const rows = [...document.querySelectorAll<HTMLElement>(ROW)];
  rows[rows.indexOf(row) + step]?.focus();
};

const describeDate = (event: CalendarEvent) => {
  const dateKey = eventDateKey(event);
  if (!dateKey) return 'No date';
  return dateKey === toJstDateKey(new Date()) ? 'Today' : format(toLocalDate(dateKey), 'MMM d');
};

const rowStyles = css({
  display: 'grid',
  columnGap: { base: '0', md: '2.5' },
  gridTemplateAreas: {
    base: '"check title actions" "check details actions"',
    md: '"when check title meta actions"'
  },
  gridTemplateColumns: {
    base: '44px minmax(0, 1fr) auto',
    md: '62px 28px minmax(0, 1fr) fit-content(45%) auto'
  },
  alignItems: 'center',
  borderColor: 'border.subtle',
  borderBottomWidth: '1px',
  w: 'full',
  minH: { base: '14', md: '10' },
  py: { base: '1.5', md: '1' },
  pl: { base: '0', md: '3.5' },
  pr: { base: '0', md: '2' },
  bg: 'bg.default',
  cursor: 'pointer',
  _first: { borderTopRadius: 'l3' },
  _last: { borderBottomRadius: 'l3', borderBottomWidth: '0' },
  _hover: { bg: 'bg.subtle' },
  _focusVisible: { outlineOffset: '-2px' },
  '&[data-next=true]': { bg: 'colorPalette.3' },
  '&[data-external=true]': { cursor: 'default' }
});

const actionStyles = css({
  gridArea: 'actions',
  display: 'flex',
  alignItems: 'center',
  '& > :is(a, button)': { minW: { base: '11', md: '8' }, h: { base: '11', md: '8' } }
});

export function TaskItem({
  event,
  onToggleComplete,
  onTaskClick,
  onDuplicate,
  onDelete,
  onMove,
  onSkip,
  extraBadges,
  extraActions = [],
  onCarryOver,
  onCreateCopy,
  onListedDay = false,
  isNext = false,
  dragHandle
}: TaskItemProps) {
  const [showCarryOver, setShowCarryOver] = useState(false);
  const title = readableTitle(event.title);
  const completed = isTaskCompleted(event);
  const isExternal = isExternalEvent(event);
  const time = formatEventTime(event);
  const when = onListedDay ? (time ?? 'All day') : describeDate(event);
  const today = toJstDateKey(new Date());
  const canMoveDay = onCarryOver && !completed && canCarryOver(event);
  const nearDays = [
    { dateKey: today, name: 'Today', Icon: CalendarCheck },
    { dateKey: shiftDateKey(today, 1), name: 'Tomorrow', Icon: CalendarPlus }
  ].filter(({ dateKey }) => dateKey !== eventDateKey(event));

  const rowActions = [
    ...extraActions,
    ...(event.link
      ? [
          {
            value: 'open-link',
            label: 'Open Link',
            icon: <ExternalLink width="16" height="16" />,
            onClick: () => window.open(event.link, '_blank', 'noopener,noreferrer')
          }
        ]
      : []),
    ...(canMoveDay
      ? [
          ...nearDays.map(({ dateKey, name, Icon }) => ({
            value: `move-${name.toLowerCase()}`,
            label: `Move to ${name}`,
            icon: <Icon width="16" height="16" />,
            onClick: () => onCarryOver(dateKey)
          })),
          {
            value: 'carry-over',
            label: 'Carry Over',
            icon: <ArrowRight width="16" height="16" />,
            onClick: () => setShowCarryOver(true)
          }
        ]
      : []),
    ...(onSkip && isSeriesInstance(event)
      ? [
          {
            value: 'skip-date',
            label: 'Skip This Date',
            icon: <CalendarX width="16" height="16" />,
            onClick: onSkip
          }
        ]
      : [])
  ];

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const row = e.currentTarget;
    const shortcuts: Record<string, (() => void) | undefined> = {
      ArrowDown: () => focusNeighbour(row, 1),
      ArrowUp: () => focusNeighbour(row, -1),
      ' ': isExternal ? undefined : onToggleComplete,
      Enter: isExternal ? undefined : onTaskClick,
      '.': () => row.querySelector<HTMLElement>('[aria-label="Task actions"]')?.click()
    };
    const run = shortcuts[e.key];
    if (!run) return;
    e.preventDefault();
    run();
  };

  return (
    <>
      <Box
        data-task-row=""
        data-next={isNext}
        data-external={isExternal}
        role="group"
        aria-label={title}
        tabIndex={0}
        onClick={isExternal ? undefined : onTaskClick}
        onKeyDown={handleKeyDown}
        className={rowStyles}
      >
        {isExternal ? (
          <Flex
            data-calendar-color={event.externalCalendarColor}
            gridArea="check"
            justifyContent="center"
            color="colorPalette.default"
          >
            <Calendar width="18" height="18" aria-hidden />
          </Flex>
        ) : (
          <Checkbox
            size="sm"
            checked={completed}
            onCheckedChange={onToggleComplete}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Complete task: ${title}`}
            gridArea="check"
            justifyContent="center"
            minW={{ base: '11', md: '7' }}
            minH={{ base: '11', md: '8' }}
          />
        )}
        <LinkifiedText
          gridArea="title"
          alignSelf={{ base: 'end', md: 'center' }}
          color={completed || isDeclined(event) ? 'fg.muted' : 'fg.default'}
          textDecoration={completed || isDeclined(event) ? 'line-through' : 'none'}
          fontSize={{ base: 'md', md: 'sm' }}
          fontWeight="medium"
          lineHeight="1.4"
          lineClamp="2"
          overflowWrap="anywhere"
        >
          {title}
        </LinkifiedText>
        <Flex
          display={{ base: 'flex', md: 'contents' }}
          gap="2"
          gridArea="details"
          alignItems="center"
          minW="0"
          overflow="hidden"
        >
          <Text
            as="span"
            data-late={isPastDue(event)}
            className={css({
              gridArea: 'when',
              flexShrink: '0',
              color: 'fg.muted',
              fontSize: 'xs',
              fontWeight: 'medium',
              fontVariantNumeric: 'tabular-nums',
              whiteSpace: 'nowrap',
              '&[data-late=true]': { color: 'red.11', fontWeight: 'semibold' }
            })}
          >
            {when}
          </Text>
          <Flex gap="2" gridArea="meta" alignItems="center" minW="0" overflow="hidden">
            {!onListedDay && time && (
              <Text as="span" color="fg.muted" fontSize="xs" fontVariantNumeric="tabular-nums">
                {time}
              </Text>
            )}
            {isNext && event.dueDate && <Countdown targetDate={event.dueDate} size="sm" />}
            <TaskMeta event={event} extraBadges={extraBadges} />
          </Flex>
        </Flex>
        <Box className={actionStyles} onClick={(e) => e.stopPropagation()}>
          {event.link && (
            <IconButton
              asChild
              variant="ghost"
              size="xs"
              aria-label="Open link"
              hideBelow={isExternal ? undefined : 'md'}
            >
              <a href={event.link} target="_blank" rel="noopener noreferrer">
                <ExternalLink width="14" height="14" />
              </a>
            </IconButton>
          )}
          {dragHandle}
          {isExternal ? (
            onCreateCopy && (
              <Button size="xs" variant="outline" aria-label="Create Task" onClick={onCreateCopy}>
                <Copy width="14" height="14" />
                <Box as="span" hideBelow="md">
                  Create Task
                </Box>
              </Button>
            )
          ) : (
            <TaskActionsMenu
              task={event}
              onEdit={onTaskClick}
              onDuplicate={onDuplicate}
              onDelete={onDelete}
              onMove={onMove}
              size="sm"
              extraActions={rowActions}
            />
          )}
        </Box>
      </Box>

      {onCarryOver && showCarryOver && (
        <CarryOverControls
          open={showCarryOver}
          onOpenChange={setShowCarryOver}
          onCarryOver={onCarryOver}
          title={`Carry over "${title}"`}
        />
      )}
    </>
  );
}
