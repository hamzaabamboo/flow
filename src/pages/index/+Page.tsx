import { useMemo } from 'react';
import { Box, Grid, VStack } from '../../../styled-system/jsx';
import { AgendaDayView } from '../../components/Agenda/AgendaDayView';
import { AgendaSidebar } from '../../components/Agenda/AgendaSidebar';
import { AgendaLoadError, AgendaLoading } from '../../components/Agenda/AgendaStatus';
import { AgendaToolbar } from '../../components/Agenda/AgendaToolbar';
import { AgendaWeekView } from '../../components/Agenda/AgendaWeekView';
import {
  bucketEvents,
  countStats,
  planCarryOver,
  type AgendaViewMode,
  type TaskHandlers
} from '../../components/Agenda/agendaEvents';
import { HabitsCard } from '../../components/Agenda/HabitsCard';
import { MoveSeriesDialog } from '../../components/Agenda/MoveSeriesDialog';
import { OtherSpaceLine } from '../../components/Agenda/OtherSpaceLine';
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
import { useQueryState } from '../../hooks/useQueryState';
import { useTaskActions } from '../../hooks/useTaskActions';
import type { CalendarEvent } from '../../shared/types/calendar';

export default function AgendaPage() {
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
    actions.moveTasks.mutate(planCarryOver(tasks, dateKey));

  const taskHandlers: TaskHandlers = {
    onToggleComplete: (event: CalendarEvent) => actions.toggleTask.mutate(event),
    onTaskClick: (event: CalendarEvent) => void editor.editTask(event),
    onDuplicate: taskActions.handleDuplicate,
    onDelete: taskActions.handleDelete,
    onMove: taskActions.handleMove,
    onSkip: (event: CalendarEvent) => actions.skipDate.mutate(event),
    extraActions: taskActions.extraActions
  };

  const isDay = viewMode === 'day';
  const sectionTitle = isDay && selectedDate === today ? 'Today' : 'Tasks';

  return (
    <VStack gap="4" alignItems="stretch" w="full" maxW={{ base: 'full', lg: '1180px' }}>
      <AgendaToolbar
        selectedDate={selectedDate}
        today={today}
        viewMode={viewMode}
        isOrganizing={autoOrganize.isOrganizing}
        onSelectDate={selectDate}
        onViewModeChange={setViewMode}
        onAutoOrganize={() => void autoOrganize.organize()}
      />

      {isDay ? (
        <Grid
          gap={{ base: '4', lg: '6' }}
          gridTemplateColumns={{ base: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 288px' }}
          alignItems="start"
        >
          <VStack gap="4" alignItems="stretch" minW="0">
            {events.isLoading ? (
              <AgendaLoading title={sectionTitle} />
            ) : events.isLoadingError ? (
              <AgendaLoadError title={sectionTitle} onRetry={() => void events.refetch()} />
            ) : (
              <>
                <AgendaDayView
                  {...taskHandlers}
                  selectedDate={selectedDate}
                  today={today}
                  events={buckets.byDay[selectedDate]}
                  onCarryOver={carryOver}
                  onCreateCopy={editor.createCopy}
                  footer={selectedDate === today && <OtherSpaceLine />}
                />
                <OverdueTasksCard
                  {...taskHandlers}
                  overdueTasks={buckets.overdue}
                  onCarryOver={carryOver}
                  isCarryingOver={actions.moveTasks.isPending}
                />
                <UpcomingTasksCard
                  {...taskHandlers}
                  upcoming={buckets.upcoming}
                  unscheduled={buckets.unscheduled}
                  onCarryOver={carryOver}
                />
              </>
            )}
          </VStack>
          <VStack gap="4" order={{ base: '-1', lg: '0' }} alignItems="stretch" minW="0">
            <HabitsCard
              habits={habits.data}
              isLoading={habits.isLoading}
              isError={habits.isLoadingError}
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
            <Box hideBelow="lg">
              <StatsCard title="Day" stats={stats} />
            </Box>
          </VStack>
        </Grid>
      ) : events.isLoading ? (
        <AgendaLoading title={sectionTitle} />
      ) : events.isLoadingError ? (
        <AgendaLoadError title={sectionTitle} onRetry={() => void events.refetch()} />
      ) : (
        <>
          <AgendaWeekView
            {...taskHandlers}
            selectedDate={selectedDate}
            today={today}
            byDay={buckets.byDay}
            habits={habits.data}
            onToggleHabits={(toggles) => actions.toggleHabits.mutate(toggles)}
            onSelectDate={selectDate}
            onOpenDay={(dateKey) => {
              selectDate(dateKey);
              setViewMode('day');
            }}
            onTaskDrop={(event, dueDate) =>
              actions.moveTasks.mutate({ moves: [{ event, dueDate }], mergeMissed: false })
            }
            onCarryOver={carryOver}
            onCreateCopy={editor.createCopy}
          />
          <AgendaSidebar
            habits={habits.data}
            isLoadingHabits={habits.isLoading}
            isErrorHabits={habits.isLoadingError}
            stats={stats}
          />
        </>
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
  );
}
