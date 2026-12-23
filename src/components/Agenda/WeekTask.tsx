import { Box, Flex, HStack } from 'styled-system/jsx';
import { css } from 'styled-system/css';
import type { CalendarEvent } from '../../shared/types/calendar';
import { isDeclined, readableTitle } from '../../shared/utils/ownerAnswer';
import { isTaskCompleted } from '../../shared/utils/taskCompletion';
import { Checkbox } from '../ui/checkbox';
import { Text } from '../ui/text';
import { formatEventTime, isExternalEvent } from './agendaEvents';
import { DragGrip } from './DragGrip';
import { TaskMeta } from './TaskMeta';

interface WeekTaskProps {
  event: CalendarEvent;
  onTaskClick: (event: CalendarEvent) => void;
  onToggleTask: (event: CalendarEvent) => void;
}

const titleStyles = css({
  w: 'full',
  color: 'fg.default',
  textAlign: 'start',
  fontSize: 'xs',
  fontWeight: 'medium',
  lineHeight: '1.35',
  lineClamp: '3',
  overflowWrap: 'anywhere',
  '&[data-closed=true]': { color: 'fg.muted', textDecoration: 'line-through' }
});

export function WeekTask({ event, onTaskClick, onToggleTask }: WeekTaskProps) {
  const isExternal = isExternalEvent(event);
  const title = readableTitle(event.title);
  const isClosed = isTaskCompleted(event) || isDeclined(event);

  return (
    <Box
      data-calendar-color={isExternal ? event.externalCalendarColor : undefined}
      data-external={isExternal}
      className={css({
        borderColor: 'border.subtle',
        borderRadius: 'l2',
        borderWidth: '1px',
        p: '1.5',
        bg: 'bg.default',
        '&[data-external=true]': { bg: 'colorPalette.3' }
      })}
    >
      <HStack gap="1" minH="8">
        {!isExternal && (
          <Checkbox
            size="sm"
            checked={isTaskCompleted(event)}
            onCheckedChange={() => onToggleTask(event)}
            aria-label={`Complete task: ${title}`}
            minH="8"
            pr="1"
          />
        )}
        <Text as="span" color="fg.muted" fontSize="xs" fontVariantNumeric="tabular-nums">
          {formatEventTime(event)}
        </Text>
        {!isExternal && (
          <Box ml="auto">
            <DragGrip event={event} />
          </Box>
        )}
      </HStack>
      {isExternal ? (
        <span className={titleStyles}>{title}</span>
      ) : (
        <button
          type="button"
          data-closed={isClosed}
          className={titleStyles}
          onClick={() => onTaskClick(event)}
        >
          {title}
        </button>
      )}
      <Flex gap="1" flexWrap="wrap" pt="1" _empty={{ display: 'none' }}>
        <TaskMeta event={event} isBrief />
      </Flex>
    </Box>
  );
}
