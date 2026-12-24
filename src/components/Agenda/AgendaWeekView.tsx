import {
  DndContext,
  DragOverlay,
  pointerWithin,
  rectIntersection,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent
} from '@dnd-kit/core';
import { useState } from 'react';
import { Box, Grid, VStack } from 'styled-system/jsx';
import type { CalendarEvent, Habit } from '../../shared/types/calendar';
import { readableTitle } from '../../shared/utils/ownerAnswer';
import { getJstDayStart, getJstMsOfDay } from '../../shared/utils/timezone';
import { Button } from '../ui/button';
import { Text } from '../ui/text';
import { AgendaDayView } from './AgendaDayView';
import { formatEventTime, isExternalEvent, type TaskHandlers } from './agendaEvents';
import { DragGrip } from './DragGrip';
import { HabitsCard } from './HabitsCard';
import type { HabitToggle } from './useAgendaMutations';
import { useWideScreen } from './useWideScreen';
import { WeekDay } from './WeekDay';
import { WeekStrip } from './WeekStrip';

interface AgendaWeekViewProps extends TaskHandlers {
  selectedDate: string;
  today: string;
  byDay: Record<string, CalendarEvent[]>;
  habits: Habit[] | undefined;
  onToggleHabits: (toggles: HabitToggle[]) => void;
  onSelectDate: (dateKey: string) => void;
  onOpenDay: (dateKey: string) => void;
  onTaskDrop: (event: CalendarEvent, dueDate: Date) => void;
  onCarryOver: (events: CalendarEvent[], dateKey: string) => void;
  onCreateCopy: (event: CalendarEvent) => void;
}

// A finger or mouse picks the day under it. The keyboard has no pointer, so the overlay decides.
const findDay: CollisionDetection = (args) =>
  args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args);

const isHabitOn = (dateKey: string) => (habit: Habit) =>
  habit.checkDate !== undefined && String(habit.checkDate).slice(0, 10) === dateKey;

const toToggle = (habit: Habit, dateKey: string, completed: boolean): HabitToggle => ({
  habitId: habit.id,
  date: dateKey,
  completed
});

export function AgendaWeekView({
  selectedDate,
  today,
  byDay,
  habits = [],
  onToggleHabits,
  onSelectDate,
  onOpenDay,
  onTaskDrop,
  onCarryOver,
  onCreateCopy,
  ...handlers
}: AgendaWeekViewProps) {
  const isWide = useWideScreen();
  const [dragged, setDragged] = useState<CalendarEvent | null>(null);
  const dayHabits = habits.filter(isHabitOn(selectedDate));

  const handleDragStart = ({ active }: DragStartEvent) =>
    setDragged((active.data.current?.event as CalendarEvent | undefined) ?? null);

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setDragged(null);
    const event = active.data.current?.event as CalendarEvent | undefined;
    if (!over || !event || active.data.current?.originalDate === over.id) return;

    const timeOfDay = event.dueDate ? getJstMsOfDay(new Date(event.dueDate)) : 0;
    onTaskDrop(event, new Date(getJstDayStart(String(over.id)).getTime() + timeOfDay));
  };

  return (
    <DndContext
      autoScroll={false}
      collisionDetection={findDay}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setDragged(null)}
    >
      {isWide ? (
        <Grid gap="1.5" gridTemplateColumns="repeat(7, minmax(0, 1fr))" w="full">
          {Object.entries(byDay).map(([dateKey, events]) => (
            <WeekDay
              key={dateKey}
              dateKey={dateKey}
              isToday={dateKey === today}
              habits={habits.filter(isHabitOn(dateKey))}
              events={events}
              onToggleHabit={(habit) =>
                onToggleHabits([toToggle(habit, dateKey, !habit.completedToday)])
              }
              onTaskClick={handlers.onTaskClick}
              onToggleTask={handlers.onToggleComplete}
              onOpenDay={() => onOpenDay(dateKey)}
            />
          ))}
        </Grid>
      ) : (
        <VStack gap="4" alignItems="stretch" w="full">
          <WeekStrip
            byDay={byDay}
            selectedDate={selectedDate}
            today={today}
            onSelectDate={onSelectDate}
          />
          {dayHabits.length > 0 && (
            <HabitsCard
              habits={dayHabits}
              isLoading={false}
              isError={false}
              onToggleHabit={(habit) =>
                onToggleHabits([toToggle(habit, selectedDate, !habit.completedToday)])
              }
              onCompleteAll={() =>
                onToggleHabits(
                  dayHabits
                    .filter((habit) => !habit.completedToday)
                    .map((habit) => toToggle(habit, selectedDate, true))
                )
              }
            />
          )}
          <AgendaDayView
            {...handlers}
            selectedDate={selectedDate}
            today={today}
            events={byDay[selectedDate] ?? []}
            onCarryOver={onCarryOver}
            onCreateCopy={onCreateCopy}
            actions={
              <Button
                variant="ghost"
                size="xs"
                h={{ base: '11', md: '8' }}
                onClick={() => onOpenDay(selectedDate)}
              >
                Open day
              </Button>
            }
            renderDragHandle={(event) => !isExternalEvent(event) && <DragGrip event={event} />}
          />
        </VStack>
      )}
      <DragOverlay>
        {dragged && (
          <Box
            borderColor="colorPalette.default"
            borderRadius="l2"
            borderWidth="1px"
            w="48"
            py="1.5"
            px="2.5"
            bg="bg.default"
            boxShadow="lg"
          >
            <Text fontSize="xs" fontWeight="medium" lineClamp="2">
              {[formatEventTime(dragged), readableTitle(dragged.title)].filter(Boolean).join(' ')}
            </Text>
          </Box>
        )}
      </DragOverlay>
    </DndContext>
  );
}
