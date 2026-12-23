import * as React from 'react';
import { format, isSameDay, addDays, startOfWeek } from 'date-fns';
import { DndContext, DragEndEvent, DragOverlay } from '@dnd-kit/core';
import { VStack, HStack, Grid, Box } from 'styled-system/jsx';
import { Text } from '../ui/text';
import { Checkbox } from '../ui/checkbox';
import type { CalendarEvent, Habit } from '../../shared/types/calendar';
import { isTaskCompleted } from '../../shared/utils/taskCompletion';
import { getJstDayStart, getJstMsOfDay } from '../../shared/utils/timezone';
import { WeekDay } from './WeekDay';

interface AgendaWeekViewProps {
  selectedDate: Date;
  viewMode: 'day' | 'week';
  groupedEvents: Record<string, CalendarEvent[]>;
  habits: Habit[] | undefined;
  onToggleHabit: (params: { habitId: string; date: Date; completed: boolean }) => void;
  onTaskClick: (event: CalendarEvent) => void;
  onToggleTask: (event: CalendarEvent) => void;
  onTaskDrop?: (event: CalendarEvent, newDate: Date) => void;
  onDateClick?: (date: Date) => void;
}

export function AgendaWeekView({
  selectedDate,
  viewMode,
  groupedEvents,
  habits,
  onToggleHabit,
  onTaskClick,
  onToggleTask,
  onTaskDrop,
  onDateClick
}: AgendaWeekViewProps) {
  const weekDates = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(selectedDate), i));
  const [activeTask, setActiveTask] = React.useState<CalendarEvent | null>(null);

  const handleDragStart = (event: DragEndEvent) => {
    const dragData = event.active.data.current;
    if (dragData?.event) {
      setActiveTask(dragData.event as CalendarEvent);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    setActiveTask(null);

    if (!over || !onTaskDrop) return;

    // Extract task info from dragged item
    const dragData = active.data.current;
    if (!dragData?.event) return;

    const task = dragData.event as CalendarEvent;
    const targetDateKey = over.id as string;

    // If dropped on same date, do nothing
    if (dragData.originalDate === targetDateKey) return;

    const timeOfDay = task.dueDate ? getJstMsOfDay(new Date(task.dueDate)) : 0;
    const newDueDate = new Date(getJstDayStart(targetDateKey).getTime() + timeOfDay);

    onTaskDrop(task, newDueDate);
  };

  return (
    <DndContext onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <VStack gap="2" alignItems="stretch" w="full" h="full" overflow="hidden">
        <Box w="full" h="full" overflowY="auto" overflowX="auto">
          <Grid gap="1" gridTemplateColumns="repeat(7, minmax(140px, 1fr))" w="full" height="100%">
            {weekDates.map((date) => {
              const isToday = isSameDay(date, new Date());
              const dateKey = format(date, 'yyyy-MM-dd');
              const dayEvents = groupedEvents[dateKey] || [];
              const isPast = date < new Date() && !isSameDay(date, new Date());

              const dayHabits =
                habits?.filter((habit) => {
                  // In week view, habits from API already have checkDate for filtering
                  if (viewMode === 'week') {
                    if (habit.checkDate instanceof Date) {
                      return format(habit.checkDate, 'yyyy-MM-dd') === dateKey;
                    }
                    return habit.checkDate === dateKey;
                  }
                  // In day view, use frequency logic
                  if (habit.frequency === 'daily') return true;
                  if (habit.frequency === 'weekly' && habit.targetDays) {
                    return habit.targetDays.includes(date.getDay());
                  }
                  return false;
                }) || [];

              return (
                <WeekDay
                  key={date.toISOString()}
                  date={date}
                  dateKey={dateKey}
                  isToday={isToday}
                  isPast={isPast}
                  dayHabits={dayHabits}
                  dayEvents={dayEvents}
                  onToggleHabit={onToggleHabit}
                  onTaskClick={onTaskClick}
                  onToggleTask={onToggleTask}
                  onDateClick={onDateClick}
                />
              );
            })}
          </Grid>
        </Box>
      </VStack>
      <DragOverlay>
        {activeTask ? (
          <Box
            borderLeftWidth="3px"
            borderLeftColor="colorPalette.default"
            borderRadius="sm"
            p="1.5"
            bg="bg.muted"
            boxShadow="lg"
            opacity={0.9}
          >
            <HStack gap="1.5" justifyContent="space-between" alignItems="center">
              <Checkbox checked={isTaskCompleted(activeTask)} size="sm" readOnly flex="1">
                <VStack gap="0" alignItems="start">
                  <Text
                    textDecoration={isTaskCompleted(activeTask) ? 'line-through' : 'none'}
                    fontSize="xs"
                    fontWeight="medium"
                    lineHeight="1.2"
                  >
                    {activeTask.title}
                  </Text>
                  {activeTask.dueDate && (
                    <Text color="fg.muted" fontSize="2xs" lineHeight="1">
                      {format(new Date(activeTask.dueDate), 'h:mm a')}
                    </Text>
                  )}
                </VStack>
              </Checkbox>
            </HStack>
          </Box>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
