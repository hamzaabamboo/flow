import { useMemo } from 'react';
import { format } from 'date-fns';
import { Box, Center, Grid, VStack } from '../../../styled-system/jsx';
import { AgendaDayView } from '../../components/Agenda/AgendaDayView';
import { AgendaSidebar } from '../../components/Agenda/AgendaSidebar';
import { AgendaToolbar } from '../../components/Agenda/AgendaToolbar';
import { AgendaWeekView } from '../../components/Agenda/AgendaWeekView';
import {
  bucketEvents,
  carriedDueDate,
  countStats,
  toLocalDate,
  type AgendaViewMode
} from '../../components/Agenda/agendaEvents';
import { HabitsCard } from '../../components/Agenda/HabitsCard';
import { MoveSeriesDialog } from '../../components/Agenda/MoveSeriesDialog';
import { OverdueTasksCard } from '../../components/Agenda/OverdueTasksCard';
import { StatsCard } from '../../components/Agenda/StatsCard';
import { UpcomingTasksCard } from '../../components/Agenda/UpcomingTasksCard';
import { useAgendaAutoOrganize } from '../../components/Agenda/useAgendaAutoOrganize';
import { useAgendaDate } from '../../components/Agenda/useAgendaDate';
import { useAgendaMutations } from '../../components/Agenda/useAgendaMutations';
import { useAgendaQueries } from '../../components/Agenda/useAgendaQueries';
import { useTaskEditor } from '../../components/Agenda/useTaskEditor';
import { AutoOrganizeDialog } from '../../components/AutoOrganize/AutoOrganizeDialog';
import { TaskDialog } from '../../components/Board/TaskDialog';
import { MoveTaskDialog } from '../../components/MoveTaskDialog';
import { Spinner } from '../../components/ui/spinner';
import { useSpace } from '../../contexts/SpaceContext';
import { useQueryState } from '../../hooks/useQueryState';
import { useTaskActions } from '../../hooks/useTaskActions';
import type { CalendarEvent } from '../../shared/types/calendar';

export default function AgendaPage() {
  const { currentSpace } = useSpace();
  const [viewMode, setViewMode] = useQueryState<AgendaViewMode>('view', 'day');
  const { selectedDate, today, selectDate } = useAgendaDate();
  const { events, habits } = useAgendaQueries(selectedDate, viewMode);
  const actions = useAgendaMutations();
  const editor = useTaskEditor(actions);
  const autoOrganize = useAgendaAutoOrganize(selectedDate, viewMode);
  const taskActions = useTaskActions();

  const buckets = useMemo(
    () => bucketEvents(events.data ?? [], selectedDate, viewMode),
    [events.data, selectedDate, viewMode]
  );
  const stats = countStats(buckets, viewMode === 'day' ? (habits.data ?? []) : []);

  const carryOver = (tasks: CalendarEvent[], dateKey: string) =>
    actions.moveTasks.mutate({
      moves: tasks.map((event) => ({ event, dueDate: carriedDueDate(event, dateKey) })),
      mergeMissed: true
    });

  const taskHandlers = {
    onToggleComplete: (event: CalendarEvent) => actions.toggleTask.mutate(event),
    onTaskClick: (event: CalendarEvent) => void editor.editTask(event),
    onDuplicate: taskActions.handleDuplicate,
    onDelete: taskActions.handleDelete,
    onMove: taskActions.handleMove,
    onSkip: (event: CalendarEvent) => actions.skipDate.mutate(event),
    extraActions: taskActions.extraActions
  };

  return (
    <Box data-space={currentSpace} p={{ base: '2', md: '4' }}>
      <VStack gap="6" alignItems="stretch">
        <AgendaToolbar
          selectedDate={selectedDate}
          today={today}
          viewMode={viewMode}
          isOrganizing={autoOrganize.isOrganizing}
          onSelectDate={selectDate}
          onViewModeChange={setViewMode}
          onAutoOrganize={() => void autoOrganize.organize()}
          onNewTask={editor.createTask}
        />

        {events.isLoading ? (
          <Center minH="60vh">
            <Spinner size="xl" label="Loading events..." />
          </Center>
        ) : events.isError ? (
          <Center>Error loading events</Center>
        ) : viewMode === 'week' ? (
          <Grid
            gap={4}
            gridTemplateColumns={{ base: '1fr', xl: '4fr 1fr' }}
            height="100%"
            minH="calc(100vh - 16rem)"
            flex={1}
          >
            <AgendaWeekView
              selectedDate={toLocalDate(selectedDate)}
              viewMode={viewMode}
              groupedEvents={buckets.byDay}
              habits={habits.data}
              onToggleHabit={({ date, ...toggle }) =>
                actions.toggleHabits.mutate([{ ...toggle, date: format(date, 'yyyy-MM-dd') }])
              }
              onTaskClick={taskHandlers.onTaskClick}
              onToggleTask={taskHandlers.onToggleComplete}
              onTaskDrop={(event, dueDate) =>
                actions.moveTasks.mutate({ moves: [{ event, dueDate }], mergeMissed: false })
              }
              onDateClick={(date) => {
                selectDate(format(date, 'yyyy-MM-dd'));
                setViewMode('day');
              }}
            />
            <AgendaSidebar
              habits={habits.data}
              isLoadingHabits={habits.isLoading}
              isErrorHabits={habits.isError}
              stats={stats}
              statsTitle="Weekly Stats"
            />
          </Grid>
        ) : (
          <Grid
            gap={4}
            gridTemplateColumns={{ base: '1fr', lg: '4fr 1fr' }}
            gridTemplateRows={{ base: 'auto auto auto', lg: 'auto auto' }}
            w="full"
          >
            <Box gridColumn={{ base: '1', lg: '2' }} gridRow={{ base: '1', lg: '1' }}>
              <HabitsCard
                habits={habits.data}
                isLoading={habits.isLoading}
                isError={habits.isError}
                onToggleHabit={(habit) =>
                  actions.toggleHabits.mutate([
                    { habitId: habit.id, date: selectedDate, completed: !habit.completedToday }
                  ])
                }
                onCompleteAll={() =>
                  actions.toggleHabits.mutate(
                    (habits.data ?? [])
                      .filter((habit) => !habit.completedToday)
                      .map(({ id }) => ({ habitId: id, date: selectedDate, completed: true }))
                  )
                }
              />
            </Box>

            <Box gridColumn={{ base: '1', lg: '1' }} gridRow={{ base: '2', lg: '1 / 3' }} minW="0">
              <VStack gap="3" alignItems="stretch" w="full">
                <OverdueTasksCard
                  {...taskHandlers}
                  overdueTasks={buckets.overdue}
                  onCarryOver={carryOver}
                  isCarryingOver={actions.moveTasks.isPending}
                />
                <AgendaDayView
                  {...taskHandlers}
                  selectedDate={toLocalDate(selectedDate)}
                  events={buckets.byDay[selectedDate]}
                  onCarryOver={(event, dateKey) => carryOver([event], dateKey)}
                  onCreateCopy={editor.createCopy}
                />
                <UpcomingTasksCard
                  {...taskHandlers}
                  upcoming={buckets.upcoming}
                  unscheduled={buckets.unscheduled}
                />
              </VStack>
            </Box>

            <Box gridColumn={{ base: '1', lg: '2' }} gridRow={{ base: '3', lg: '2' }}>
              <StatsCard title="Daily Stats" stats={stats} />
            </Box>
          </Grid>
        )}

        <TaskDialog {...editor.dialog} />
        <MoveSeriesDialog {...editor.moveDialog} />
        <MoveTaskDialog
          open={taskActions.isMoveDialogOpen}
          onOpenChange={taskActions.setIsMoveDialogOpen}
          task={taskActions.taskToMove}
          onMove={(taskId, columnId) => taskActions.moveTaskMutation.mutate({ taskId, columnId })}
          isMoving={taskActions.isMoving}
        />
        <AutoOrganizeDialog {...autoOrganize.dialog} />
      </VStack>
    </Box>
  );
}
