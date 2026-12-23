import { GripVertical } from 'lucide-react';
import { useDraggable } from '@dnd-kit/core';
import { HStack, Box } from 'styled-system/jsx';
import { css } from 'styled-system/css';
import { Text } from '../ui/text';
import { Checkbox } from '../ui/checkbox';
import type { CalendarEvent } from '../../shared/types/calendar';
import { isDeclined } from '../../shared/utils/ownerAnswer';
import { isTaskCompleted } from '../../shared/utils/taskCompletion';
import { formatEventTime } from './agendaEvents';

export function WeekTask({
  event,
  dateKey,
  onTaskClick,
  onToggleTask
}: {
  event: CalendarEvent;
  dateKey: string;
  onTaskClick: (event: CalendarEvent) => void;
  onToggleTask: (event: CalendarEvent) => void;
}) {
  const isExternal = event.type === 'external';
  const isStruckOut = isTaskCompleted(event) || isDeclined(event);
  const time = formatEventTime(event);
  const timeLabel = time && (
    <Text as="span" color="fg.muted" fontVariantNumeric="tabular-nums">
      {time}{' '}
    </Text>
  );

  // Only enable drag for non-external events
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `${event.id}-${dateKey}`,
    data: { event, originalDate: dateKey },
    disabled: isExternal
  });

  const style = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
        opacity: isDragging ? 0.5 : 1
      }
    : {};

  return (
    <Box
      key={`${event.id}-${event.instanceDate}`}
      ref={!isExternal ? setNodeRef : undefined}
      data-priority={event.priority || 'none'}
      data-calendar-color={isExternal ? event.externalCalendarColor : undefined}
      data-is-external={isExternal}
      style={style}
      className={css({
        borderLeftWidth: '3px',
        borderLeftColor: 'colorPalette.default',
        borderRadius: 'sm',
        p: '1',
        bg: 'bg.muted',
        transition: 'all 0.2s',
        '&[data-is-external=false]:hover': {
          bg: 'bg.subtle'
        }
      })}
    >
      <HStack gap="1" justifyContent="space-between" alignItems="center">
        {/* Drag Handle - only for HamFlow tasks */}
        {!isExternal && (
          <Box
            {...attributes}
            {...listeners}
            cursor="grab"
            _active={{ cursor: 'grabbing' }}
            color="fg.muted"
            _hover={{ color: 'fg.default' }}
            transition="color 0.2s"
            onClick={(e) => e.stopPropagation()}
          >
            <GripVertical size={14} />
          </Box>
        )}

        {isExternal ? (
          <Text fontSize="xs" fontWeight="medium" lineHeight="1.2" flex="1" minW="0">
            {timeLabel}
            {event.title}
          </Text>
        ) : (
          <Checkbox
            checked={isTaskCompleted(event)}
            size="sm"
            onCheckedChange={() => onToggleTask(event)}
            flex="1"
            minW="0"
          >
            <Text
              textDecoration={isStruckOut ? 'line-through' : 'none'}
              fontSize="xs"
              fontWeight="medium"
              lineHeight="1.2"
              cursor="pointer"
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onTaskClick(event);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  e.preventDefault();
                  onTaskClick(event);
                }
              }}
              tabIndex={0}
            >
              {timeLabel}
              {event.title}
            </Text>
          </Checkbox>
        )}
      </HStack>
    </Box>
  );
}
