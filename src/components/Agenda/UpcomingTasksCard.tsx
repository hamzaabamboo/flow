import { useState } from 'react';
import { format } from 'date-fns';
import { VStack, HStack } from 'styled-system/jsx';
import * as Card from '../ui/styled/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Text } from '../ui/text';
import { TaskItem, type TaskAction } from './TaskItem';
import type { CalendarEvent } from '../../shared/types/calendar';

interface UpcomingTasksCardProps {
  upcoming: CalendarEvent[];
  unscheduled: CalendarEvent[];
  onToggleComplete: (task: CalendarEvent) => void;
  onTaskClick: (task: CalendarEvent) => void;
  onDuplicate?: (task: CalendarEvent) => void;
  onDelete?: (task: CalendarEvent) => void;
  onMove?: (task: CalendarEvent) => void;
  onSkip?: (task: CalendarEvent) => void;
  extraActions?: TaskAction[];
}

const UNSCHEDULED_PREVIEW = 5;

export function UpcomingTasksCard({
  upcoming,
  unscheduled,
  onToggleComplete,
  onTaskClick,
  onDuplicate,
  onDelete,
  onMove,
  onSkip,
  extraActions
}: UpcomingTasksCardProps) {
  const [showAll, setShowAll] = useState(false);
  const total = upcoming.length + unscheduled.length;
  const listed = showAll ? unscheduled : unscheduled.slice(0, UNSCHEDULED_PREVIEW);

  if (total === 0) {
    return null;
  }

  const renderTask = (event: CalendarEvent) => (
    <TaskItem
      key={`${event.id}-${event.instanceDate}`}
      event={event}
      onToggleComplete={() => onToggleComplete(event)}
      onTaskClick={() => onTaskClick(event)}
      onDuplicate={onDuplicate ? () => onDuplicate(event) : undefined}
      onDelete={onDelete ? () => onDelete(event) : undefined}
      onMove={onMove ? () => onMove(event) : undefined}
      onSkip={onSkip ? () => onSkip(event) : undefined}
      extraActions={extraActions}
      extraBadges={
        <>
          <Badge size="sm" variant="solid" colorPalette="gray">
            {event.dueDate ? format(new Date(event.dueDate), 'EEE, MMM d') : 'No date'}
          </Badge>
          {event.boardName && event.columnName && (
            <>
              <Badge size="sm" variant="outline">
                {event.boardName}
              </Badge>
              <Badge size="sm" variant="subtle">
                {event.columnName}
              </Badge>
            </>
          )}
        </>
      }
    />
  );

  return (
    <Card.Root>
      <Card.Header p="4">
        <HStack justifyContent="space-between" alignItems="center">
          <VStack gap="0" alignItems="start">
            <Card.Title fontSize="lg">Upcoming & Unscheduled</Card.Title>
            <Text color="fg.muted" fontSize="sm">
              {total} task{total !== 1 ? 's' : ''}
            </Text>
          </VStack>
        </HStack>
      </Card.Header>
      <Card.Body p="4" pt="0" overflow="visible">
        <VStack gap="2" alignItems="stretch">
          {upcoming.map(renderTask)}
          {listed.map(renderTask)}
          {unscheduled.length > UNSCHEDULED_PREVIEW && (
            <Button variant="ghost" size="sm" onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Show fewer' : `Show all ${unscheduled.length} tasks without a date`}
            </Button>
          )}
        </VStack>
      </Card.Body>
    </Card.Root>
  );
}
