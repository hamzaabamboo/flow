import { useDroppable } from '@dnd-kit/core';
import { format } from 'date-fns';
import { css } from 'styled-system/css';
import { Box, HStack, VStack } from 'styled-system/jsx';
import type { CalendarEvent, Habit } from '../../shared/types/calendar';
import { Checkbox } from '../ui/checkbox';
import { Text } from '../ui/text';
import { formatEventTime, toLocalDate } from './agendaEvents';
import { HabitLink } from './HabitLink';
import { WeekTask } from './WeekTask';

interface WeekDayProps {
  dateKey: string;
  isToday: boolean;
  habits: Habit[];
  events: CalendarEvent[];
  onToggleHabit: (habit: Habit) => void;
  onTaskClick: (event: CalendarEvent) => void;
  onToggleTask: (event: CalendarEvent) => void;
  onOpenDay: () => void;
}

const LAST = '99:99';

const columnStyles = css({
  borderColor: 'border.subtle',
  borderRadius: 'l3',
  borderWidth: '1px',
  minW: '0',
  p: '1',
  bg: 'bg.subtle',
  '&[data-over=true]': { outline: '2px solid', outlineColor: 'colorPalette.default' }
});

const headerStyles = css({
  display: 'flex',
  gap: '1.5',
  justifyContent: 'center',
  alignItems: 'baseline',
  borderRadius: 'l2',
  w: 'full',
  py: '2',
  color: 'fg.muted',
  fontSize: 'sm',
  fontWeight: 'semibold',
  fontVariantNumeric: 'tabular-nums',
  cursor: 'pointer',
  _hover: { bg: 'bg.muted' },
  '&[aria-current=date]': { color: 'colorPalette.11' }
});

export function WeekDay({
  dateKey,
  isToday,
  habits,
  events,
  onToggleHabit,
  onTaskClick,
  onToggleTask,
  onOpenDay
}: WeekDayProps) {
  const { setNodeRef, isOver } = useDroppable({ id: dateKey });
  const date = toLocalDate(dateKey);
  const items = [
    ...habits.map((habit) => ({ habit, event: undefined, time: habit.reminderTime ?? LAST })),
    ...events.map((event) => ({ habit: undefined, event, time: formatEventTime(event) ?? '' }))
  ].toSorted((a, b) => a.time.localeCompare(b.time));

  return (
    <Box ref={setNodeRef} data-over={isOver} className={columnStyles}>
      <button
        type="button"
        className={headerStyles}
        aria-current={isToday ? 'date' : undefined}
        aria-label={`Open ${format(date, 'EEEE, MMMM d')}`}
        onClick={onOpenDay}
      >
        <span>{format(date, 'EEE')}</span>
        <span>{format(date, 'd')}</span>
      </button>
      <VStack gap="1" alignItems="stretch" minH="xs">
        {items.map(({ habit, event }) =>
          event ? (
            <WeekTask
              key={`${event.id}-${event.instanceDate}`}
              event={event}
              onTaskClick={onTaskClick}
              onToggleTask={onToggleTask}
            />
          ) : (
            <HStack key={`habit-${habit.id}`} gap="1" borderRadius="l2" px="1.5">
              <Checkbox
                size="sm"
                checked={habit.completedToday}
                onCheckedChange={() => onToggleHabit(habit)}
                flex="1"
                minW="0"
                minH="8"
                cursor="pointer"
              >
                <Text
                  as="span"
                  color="fg.muted"
                  textDecoration={habit.completedToday ? 'line-through' : 'none'}
                  fontSize="xs"
                  lineHeight="1.35"
                  lineClamp="2"
                  overflowWrap="anywhere"
                >
                  {habit.name}
                </Text>
              </Checkbox>
              {(habit.currentStreak ?? 0) > 0 && (
                <Text fontSize="xs" fontVariantNumeric="tabular-nums">
                  🔥{habit.currentStreak}
                </Text>
              )}
              {habit.link && <HabitLink href={habit.link} name={habit.name} />}
            </HStack>
          )
        )}
      </VStack>
    </Box>
  );
}
