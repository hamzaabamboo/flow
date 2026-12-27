import { format } from 'date-fns';
import type { ReactNode } from 'react';
import { VStack } from 'styled-system/jsx';
import type { CalendarEvent } from '../../shared/types/calendar';
import { isTaskCompleted } from '../../shared/utils/taskCompletion';
import { openQuickAdd } from '../QuickAdd/openQuickAdd';
import { Button } from '../ui/button';
import { Text } from '../ui/text';
import {
  isOpen,
  listInDayOrder,
  nextTimedEvent,
  toLocalDate,
  type TaskHandlers
} from './agendaEvents';
import { AgendaSection } from './AgendaSection';
import { TaskRows } from './TaskRows';

interface AgendaDayViewProps extends TaskHandlers {
  selectedDate: string;
  today: string;
  events: CalendarEvent[];
  onCarryOver: (events: CalendarEvent[], dateKey: string) => void;
  onCreateCopy: (event: CalendarEvent) => void;
  actions?: ReactNode;
  footer?: ReactNode;
  renderDragHandle?: (event: CalendarEvent) => ReactNode;
}

export function AgendaDayView({
  selectedDate,
  today,
  events,
  actions,
  footer,
  ...rows
}: AgendaDayViewProps) {
  const isToday = selectedDate === today;
  const listed = listInDayOrder(events);
  const openCount = events.filter(isOpen).length;
  const doneCount = events.filter(isTaskCompleted).length;
  const dayName = isToday ? 'today' : `on ${format(toLocalDate(selectedDate), 'EEE, MMM d')}`;

  return (
    <AgendaSection
      title={isToday ? 'Today' : format(toLocalDate(selectedDate), 'EEE, MMM d')}
      meta={doneCount ? `${openCount} open, ${doneCount} done` : openCount || undefined}
      actions={actions}
    >
      {listed.length > 0 ? (
        <TaskRows
          {...rows}
          events={listed}
          onListedDay
          nextEvent={isToday ? nextTimedEvent(listed) : undefined}
        />
      ) : (
        <VStack gap="3" py="8" px="3.5">
          <Text color="fg.muted" fontSize="sm">
            Nothing due {dayName}
          </Text>
          <Button
            variant="outline"
            size="sm"
            h={{ base: '11', md: '9' }}
            onClick={() => openQuickAdd(selectedDate)}
          >
            Add task
          </Button>
        </VStack>
      )}
      {footer}
    </AgendaSection>
  );
}
