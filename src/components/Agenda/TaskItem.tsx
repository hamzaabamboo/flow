import { ExternalLink, ArrowRight, Calendar, CalendarX, Copy, FileText } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Badge } from '../ui/badge';
import { Checkbox } from '../ui/checkbox';
import { Text } from '../ui/text';
import { IconButton } from '../ui/icon-button';
import { Button } from '../ui/button';
import { PriorityBadge } from '../PriorityBadge';
import { LinkifiedText } from '../ui/linkified-text';
import { Countdown } from '../ui/countdown';
import { TaskActionsMenu } from '../TaskActionsMenu';
import { CarryOverControls } from './CarryOverControls';
import {
  canCarryOver,
  formatEventTime,
  isAllDay,
  isExternalEvent,
  isPastDue,
  isSeriesInstance
} from './agendaEvents';
import type { CalendarEvent } from '../../shared/types/calendar';
import { Box, HStack, VStack } from 'styled-system/jsx';
import { css } from 'styled-system/css';
import { isDeclined } from '../../shared/utils/ownerAnswer';
import { isTaskCompleted } from '../../shared/utils/taskCompletion';

export interface TaskAction {
  value: string;
  label: string;
  icon: ReactNode;
  onClick: (task: CalendarEvent) => void;
}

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
}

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
  onCreateCopy
}: TaskItemProps) {
  const [showCarryOver, setShowCarryOver] = useState(false);
  const completed = isTaskCompleted(event);
  const declined = isDeclined(event);
  const isExternal = isExternalEvent(event);
  const pastDue = isPastDue(event);
  const time = formatEventTime(event);
  const showCountdown =
    event.dueDate &&
    !completed &&
    !declined &&
    !isAllDay(event) &&
    (pastDue || new Date(event.dueDate) > new Date());
  const skipAction =
    onSkip && isSeriesInstance(event)
      ? [
          {
            value: 'skip-date',
            label: 'Skip This Date',
            icon: <CalendarX width="16" height="16" />,
            onClick: onSkip
          }
        ]
      : [];

  return (
    <>
      <Box
        data-priority={event.priority || 'none'}
        data-calendar-color={isExternal ? event.externalCalendarColor : undefined}
        data-is-external={isExternal}
        data-is-declined={declined}
        onClick={isExternal ? undefined : onTaskClick}
        borderColor="border.default"
        borderLeftWidth="4px"
        borderLeftColor="colorPalette.default"
        borderRadius="md"
        borderWidth="1px"
        w="full"
        p="3"
        transition="all 0.2s"
        className={css({
          cursor: 'pointer',
          bg: 'bg.default',
          '&[data-is-external=true]': {
            cursor: 'default',
            bg: 'bg.subtle'
          },
          '&[data-is-declined=true]': {
            opacity: 0.6
          },
          '&[data-is-external=false]:hover': {
            bg: 'bg.subtle',
            boxShadow: 'sm'
          }
        })}
      >
        <HStack
          gap="2"
          flexDirection={{ base: 'column', sm: 'row' }}
          justify="space-between"
          alignItems={{ base: 'stretch', sm: 'center' }}
        >
          <HStack flex="1" gap="2" alignItems="center" minW="0">
            {isExternal ? (
              <Box color="colorPalette.default">
                <Calendar width="20" height="20" />
              </Box>
            ) : (
              <Checkbox
                size="sm"
                checked={completed}
                onCheckedChange={onToggleComplete}
                onClick={(e) => e.stopPropagation()}
                aria-label={`Complete task: ${event.title}`}
              />
            )}
            <VStack flex="1" gap="1" alignItems="start" minW="0">
              <HStack gap="2" alignItems="center" flexWrap="wrap">
                {time && (
                  <Text
                    color="fg.muted"
                    fontSize="sm"
                    fontWeight="semibold"
                    fontVariantNumeric="tabular-nums"
                  >
                    {time}
                  </Text>
                )}
                <LinkifiedText
                  color={completed ? 'fg.subtle' : 'fg.default'}
                  textDecoration={completed || declined ? 'line-through' : 'none'}
                  fontSize="sm"
                  fontWeight="medium"
                  lineClamp="2"
                >
                  {event.title}
                </LinkifiedText>
                {event.link && (
                  <IconButton
                    asChild
                    variant="ghost"
                    size="xs"
                    aria-label="Open link"
                    onClick={(e) => e.stopPropagation()}
                    colorPalette="gray"
                  >
                    <a href={event.link} target="_blank" rel="noopener noreferrer">
                      <ExternalLink width="14" height="14" />
                    </a>
                  </IconButton>
                )}
                {isExternal && event.externalCalendarName && (
                  <Box data-calendar-color={event.externalCalendarColor}>
                    <Badge variant="subtle" size="sm">
                      {event.externalCalendarName}
                    </Badge>
                  </Box>
                )}
                {declined && (
                  <Badge variant="subtle" colorPalette="gray" size="sm">
                    Not going
                  </Badge>
                )}
                {event.priority && <PriorityBadge priority={event.priority} size="sm" />}
                {event.noteId && (
                  <Badge variant="outline" colorPalette="blue" size="sm">
                    <HStack gap="1">
                      <FileText width="12" height="12" />
                      Note
                    </HStack>
                  </Badge>
                )}
                {extraBadges}
              </HStack>
              <HStack gap="2" flexWrap="wrap">
                {showCountdown && <Countdown targetDate={event.dueDate!} size="sm" />}
                {event.labels && event.labels.length > 0 && (
                  <>
                    {event.labels.slice(0, 2).map((label) => (
                      <Badge key={label} variant="subtle" size="sm">
                        {label}
                      </Badge>
                    ))}
                    {event.labels.length > 2 && (
                      <Text color="fg.muted" fontSize="xs">
                        +{event.labels.length - 2}
                      </Text>
                    )}
                  </>
                )}
              </HStack>
            </VStack>
          </HStack>
          <HStack gap="1" flexShrink={0} justify="flex-end">
            {isExternal ? (
              onCreateCopy && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCreateCopy();
                  }}
                >
                  <Copy width="14" height="14" />
                  Create Task
                </Button>
              )
            ) : (
              <>
                {onCarryOver && pastDue && canCarryOver(event) && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowCarryOver(!showCarryOver);
                    }}
                    colorPalette="orange"
                  >
                    <ArrowRight width="14" height="14" />
                    {showCarryOver ? 'Cancel' : 'Carry Over'}
                  </Button>
                )}
                <TaskActionsMenu
                  task={event}
                  onEdit={onTaskClick}
                  onDuplicate={onDuplicate}
                  onDelete={onDelete}
                  onMove={onMove}
                  size="sm"
                  extraActions={[...extraActions, ...skipAction]}
                />
              </>
            )}
          </HStack>
        </HStack>
      </Box>

      {onCarryOver && showCarryOver && (
        <CarryOverControls
          open={showCarryOver}
          onOpenChange={setShowCarryOver}
          onCarryOver={onCarryOver}
          buttonText="Move Task"
          colorPalette="orange"
        />
      )}
    </>
  );
}
