import { format } from 'date-fns';
import { ExternalLink } from 'lucide-react';
import { useDroppable } from '@dnd-kit/core';
import { VStack, HStack, Box } from 'styled-system/jsx';
import { css } from 'styled-system/css';
import { Text } from '../ui/text';
import { Checkbox } from '../ui/checkbox';
import type { CalendarEvent, Habit } from '../../shared/types/calendar';
import { WeekTask } from './WeekTask';

export function WeekDay({
  date,
  dateKey,
  isToday,
  isPast,
  dayHabits,
  dayEvents,
  onToggleHabit,
  onTaskClick,
  onToggleTask,
  onDateClick
}: {
  date: Date;
  dateKey: string;
  isToday: boolean;
  isPast: boolean;
  dayHabits: Habit[];
  dayEvents: CalendarEvent[];
  onToggleHabit: (params: { habitId: string; date: Date; completed: boolean }) => void;
  onTaskClick: (event: CalendarEvent) => void;
  onToggleTask: (event: CalendarEvent) => void;
  onDateClick?: (date: Date) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: dateKey,
    data: { date, dateKey }
  });

  return (
    <Box
      ref={setNodeRef}
      className={css({
        borderColor: 'border.default',
        bg: 'bg.default',
        opacity: 1,
        transition: 'all 0.2s',
        '&[data-is-today=true]': {
          borderColor: 'colorPalette.default',
          bg: 'colorPalette.subtle'
        },
        '&[data-is-past=true]': {
          opacity: 0.7
        },
        '&[data-is-over=true]': {
          borderColor: 'colorPalette.default',
          borderWidth: '2px'
        }
      })}
      key={date.toISOString()}
      data-is-today={isToday}
      data-is-past={isPast}
      data-is-over={isOver}
      borderRadius="lg"
      borderWidth="1px"
      overflow="hidden"
    >
      {/* Day Header */}
      <Box
        className={css({
          bg: 'bg.subtle',
          borderBottomWidth: '1px',
          borderBottomColor: 'border.default',
          py: '1',
          px: '1',
          transition: 'all 0.2s',
          '&[data-is-today=true]': {
            bg: 'colorPalette.subtle'
          },
          '&[data-clickable=true]': {
            cursor: 'pointer'
          },
          '&[data-clickable=false]': {
            cursor: 'default'
          },
          '&[data-clickable=true]:hover': {
            bg: 'bg.muted'
          },
          '&[data-clickable=true][data-is-today=true]:hover': {
            bg: 'colorPalette.muted'
          }
        })}
        data-is-today={isToday}
        data-clickable={!!onDateClick}
        onClick={onDateClick ? () => onDateClick(date) : undefined}
      >
        <VStack gap="0" alignItems="center">
          <Text
            data-is-today={isToday}
            className={css({
              color: 'fg.muted',
              fontSize: 'xs',
              fontWeight: 'semibold',
              textTransform: 'uppercase',
              '&[data-is-today=true]': {
                color: 'colorPalette.default'
              }
            })}
          >
            {format(date, 'EEE')}
          </Text>
          <Text
            data-is-today={isToday}
            className={css({
              color: 'fg.default',
              fontSize: 'lg',
              fontWeight: 'bold',
              '&[data-is-today=true]': {
                color: 'colorPalette.default'
              }
            })}
          >
            {format(date, 'd')}
          </Text>
        </VStack>
      </Box>

      {/* Day Content */}
      <Box minH="xs" maxH="2xl" p="1" overflowY="auto">
        <VStack gap="1" alignItems="stretch">
          {/* Combined Habits and Tasks - Sorted by Time */}
          {(() => {
            // Combine habits and tasks with a type indicator
            const combined = [
              ...dayHabits.map((h) => ({
                type: 'habit' as const,
                item: h,
                time: h.reminderTime
              })),
              ...dayEvents.map((e) => ({
                type: 'task' as const,
                item: e,
                time: e.dueDate
              }))
            ];

            // Sort by time
            combined.sort((a, b) => {
              if (a.time && b.time) {
                let aTime: number;
                let bTime: number;

                // For habits, reminderTime is "HH:mm" format - convert to minutes since midnight
                if (a.type === 'habit') {
                  const [hours, minutes] = a.time.split(':').map(Number);
                  aTime = hours * 60 + minutes;
                } else {
                  // For tasks, dueDate is ISO string - extract time
                  const taskDate = new Date(a.time);
                  aTime = taskDate.getHours() * 60 + taskDate.getMinutes();
                }

                if (b.type === 'habit') {
                  const [hours, minutes] = b.time.split(':').map(Number);
                  bTime = hours * 60 + minutes;
                } else {
                  const taskDate = new Date(b.time);
                  bTime = taskDate.getHours() * 60 + taskDate.getMinutes();
                }

                return aTime - bTime;
              }
              // Items without time go to bottom
              if (!a.time) return 1;
              if (!b.time) return -1;
              return 0;
            });

            return combined.map((item) => {
              if (item.type === 'habit') {
                const habit = item.item;
                return (
                  <Box
                    className={css({
                      bg: 'bg.muted',
                      '&[data-completed=true]': {
                        bg: 'green.subtle'
                      }
                    })}
                    key={`habit-${habit.id}-${dateKey}`}
                    onClick={() =>
                      onToggleHabit({
                        habitId: habit.id,
                        date,
                        completed: !habit.completedToday
                      })
                    }
                    data-completed={habit.completedToday}
                    cursor="pointer"
                    borderLeftWidth="3px"
                    borderLeftColor="colorPalette.default"
                    borderRadius="sm"
                    p="1"
                    transition="all 0.2s"
                    _hover={{ bg: 'bg.subtle' }}
                  >
                    <HStack gap="1" justifyContent="space-between" alignItems="center">
                      <Checkbox checked={habit.completedToday} size="sm" readOnly flex="1" minW="0">
                        <Text
                          textDecoration={habit.completedToday ? 'line-through' : 'none'}
                          fontSize="xs"
                          fontWeight="medium"
                          lineHeight="1.2"
                        >
                          {habit.name}
                        </Text>
                      </Checkbox>
                      <HStack gap="1" alignItems="center">
                        {habit.link && (
                          <a
                            href={habit.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            style={{ display: 'flex', alignItems: 'center' }}
                          >
                            <ExternalLink width="12" height="12" />
                          </a>
                        )}
                        {(habit.currentStreak ?? 0) > 0 && (
                          <Text fontSize="xs" fontWeight="bold">
                            🔥{habit.currentStreak}
                          </Text>
                        )}
                      </HStack>
                    </HStack>
                  </Box>
                );
              } else {
                const event = item.item;
                return (
                  <WeekTask
                    key={`${event.id}-${event.instanceDate}`}
                    event={event}
                    dateKey={dateKey}
                    onTaskClick={onTaskClick}
                    onToggleTask={onToggleTask}
                  />
                );
              }
            });
          })()}
        </VStack>
      </Box>
    </Box>
  );
}
