import { useDraggable } from '@dnd-kit/core';
import { GripVertical } from 'lucide-react';
import { css } from 'styled-system/css';
import type { CalendarEvent } from '../../shared/types/calendar';
import { readableTitle } from '../../shared/utils/ownerAnswer';
import { eventDateKey, isExternalEvent } from './agendaEvents';

export const dragId = (event: CalendarEvent) => `${event.id}-${event.instanceDate ?? ''}`;

const gripStyles = css({
  display: 'inline-flex',
  flexShrink: '0',
  justifyContent: 'center',
  alignItems: 'center',
  borderRadius: 'l2',
  minW: '8',
  minH: '8',
  color: 'fg.muted',
  cursor: 'grab',
  touchAction: 'none',
  _hover: { color: 'fg.default', bg: 'bg.muted' },
  _active: { cursor: 'grabbing' },
  '@media (pointer: coarse)': { minW: '11', minH: '11' }
});

export function DragGrip({ event }: { event: CalendarEvent }) {
  const { attributes, listeners, setNodeRef } = useDraggable({
    id: dragId(event),
    data: { event, originalDate: eventDateKey(event) },
    disabled: isExternalEvent(event)
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      aria-label={`Move ${readableTitle(event.title)} to another day`}
      className={gripStyles}
      onClick={(e) => e.stopPropagation()}
    >
      <GripVertical size={16} aria-hidden />
    </button>
  );
}
