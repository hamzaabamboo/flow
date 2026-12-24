import type { ReactNode } from 'react';
import type { CalendarEvent } from '../../shared/types/calendar';
import type { TaskHandlers } from './agendaEvents';
import { TaskItem } from './TaskItem';

export interface TaskRowsProps extends TaskHandlers {
  events: CalendarEvent[];
  onCarryOver?: (events: CalendarEvent[], dateKey: string) => void;
  onCreateCopy?: (event: CalendarEvent) => void;
  onListedDay?: boolean;
  nextEvent?: CalendarEvent;
  renderDragHandle?: (event: CalendarEvent) => ReactNode;
}

export function TaskRows({
  events,
  onToggleComplete,
  onTaskClick,
  onDuplicate,
  onDelete,
  onMove,
  onSkip,
  extraActions,
  onCarryOver,
  onCreateCopy,
  onListedDay,
  nextEvent,
  renderDragHandle
}: TaskRowsProps) {
  return events.map((event) => (
    <TaskItem
      key={`${event.id}-${event.instanceDate}`}
      event={event}
      onToggleComplete={() => onToggleComplete(event)}
      onTaskClick={() => onTaskClick(event)}
      onDuplicate={() => onDuplicate(event)}
      onDelete={() => onDelete(event)}
      onMove={() => onMove(event)}
      onSkip={() => onSkip(event)}
      onCarryOver={onCarryOver && ((dateKey) => onCarryOver([event], dateKey))}
      onCreateCopy={onCreateCopy && (() => onCreateCopy(event))}
      extraActions={extraActions}
      onListedDay={onListedDay}
      isNext={event === nextEvent}
      dragHandle={renderDragHandle?.(event)}
    />
  ));
}
