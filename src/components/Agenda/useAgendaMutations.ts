import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { api } from '../../api/client';
import { nextChange } from '../../contexts/changeOrder';
import { useToaster } from '../../contexts/ToasterContext';
import { AGENDA_CHANGE, refreshTaskViews } from '../../shared/queryKeys';
import type { CalendarEvent } from '../../shared/types/calendar';
import { isTaskCompleted } from '../../shared/utils/taskCompletion';
import { toJstDateKey } from '../../shared/utils/timezone';
import type { TaskFormValues } from '../Board/taskForm';
import {
  showCompleted,
  showHabits,
  showMoved,
  type HabitToggle,
  type MovedEvent
} from './agendaCache';
import { isSeriesInstance, toLocalDate } from './agendaEvents';

interface ToggledEvent extends CalendarEvent {
  returnToColumnId?: string;
}

interface SeriesChange {
  event: CalendarEvent;
  values: Partial<TaskFormValues>;
}

const patchTask = async (id: string, values: Partial<TaskFormValues>) => {
  const { error } = await api.api.tasks({ id }).patch(values);
  if (error) throw new Error('Failed to update task');
};

interface EventMoves {
  moves: MovedEvent[];
  mergeMissed: boolean;
  joinTargetDay?: boolean;
}

const moveEvents = async ({ moves, ...options }: EventMoves) => {
  const { error } = await api.api.calendar.reschedule.post({
    items: moves.map(({ event, dueDate }) => ({
      taskId: event.id,
      instanceDate: isSeriesInstance(event) ? event.instanceDate : undefined,
      dueDate: dueDate!.toISOString()
    })),
    ...options
  });
  if (error) throw new Error('Failed to move task');
};

const starts = new WeakMap<object, number>();

const markStart = (change: object) => starts.set(change, nextChange());
const getStart = (change: object) => starts.get(change) ?? 0;

export function useAgendaMutations() {
  const queryClient = useQueryClient();
  const { toast, forgetUndo } = useToaster();
  // A reload between two quick changes would briefly bring back what the second one just changed
  const refresh = () => {
    if (queryClient.isMutating({ mutationKey: AGENDA_CHANGE }) > 1) return;
    void refreshTaskViews(queryClient);
    void queryClient.invalidateQueries({ queryKey: ['habits'] });
  };
  const showError = (error: Error) =>
    toast?.(
      error instanceof TypeError ? 'No connection. The change was not saved' : error.message,
      {
        type: 'error'
      }
    );
  const settle = { mutationKey: AGENDA_CHANGE, onError: showError, onSettled: refresh };
  const settleShown = {
    mutationKey: AGENDA_CHANGE,
    onError: (error: Error, _change: unknown, undo?: () => void) => {
      undo?.();
      showError(error);
    },
    onSettled: refresh
  };

  const toggleTask = useMutation({
    ...settleShown,
    mutationFn: async (event: ToggledEvent) => {
      const { error } = await api.api.tasks({ id: event.id }).patch(
        event.returnToColumnId
          ? { columnId: event.returnToColumnId }
          : {
              completed: !isTaskCompleted(event),
              ...(event.instanceDate && { instanceDate: event.instanceDate })
            }
      );
      if (error) {
        const reason = (error.value as { error?: string } | null)?.error;
        throw new Error(reason ?? `Failed to update "${event.title}"`);
      }
    },
    onMutate: (event) => {
      markStart(event);
      if (isTaskCompleted(event)) forgetUndo?.([event.id]);
      return showCompleted(queryClient, event, !isTaskCompleted(event));
    },
    onSuccess: (_data, event) => {
      if (!isTaskCompleted(event)) offerUndo(event);
    }
  });

  function offerUndo(event: CalendarEvent): void {
    toast?.(event.title, {
      title: 'Task completed',
      type: 'success',
      undo: {
        kind: 'task',
        key: `${event.id}|${event.instanceDate ?? ''}`,
        taskId: event.id,
        name: event.title,
        title: 'Task completed',
        startedAt: getStart(event),
        describe: (count) => `${count} tasks completed`,
        run: () =>
          toggleTask.mutate({
            ...event,
            completed: true,
            returnToColumnId: event.recurringPattern ? undefined : event.columnId
          })
      }
    });
  }

  const toggleHabits = useMutation({
    ...settleShown,
    mutationFn: async (toggles: HabitToggle[]) => {
      const results = await Promise.all(
        toggles.map(({ habitId, date, completed }) =>
          api.api.habits({ id: habitId }).log.post({ date, completed })
        )
      );
      if (results.some(({ error }) => error)) throw new Error('Failed to update habit');
    },
    onMutate: (toggles) => showHabits(queryClient, toggles)
  });

  const createTask = useMutation({
    mutationFn: async (values: TaskFormValues) => {
      const { error } = await api.api.tasks.post(values);
      if (error) throw new Error('Failed to create task');
    },
    ...settle
  });

  const updateTask = useMutation({
    onMutate: ({ id }) => forgetUndo?.([id]),
    mutationFn: ({ id, values }: { id: string; values: Partial<TaskFormValues> }) =>
      patchTask(id, values),
    ...settle
  });

  const moveTasks = useMutation({
    ...settleShown,
    mutationFn: (options: EventMoves) => moveEvents(options),
    onMutate: ({ moves, mergeMissed, joinTargetDay = mergeMissed }) => {
      markStart(moves);
      if (moves.length > 1 || moves[0]?.event.recurringPattern) {
        forgetUndo?.(moves.map(({ event }) => event.id));
      }
      return showMoved(queryClient, moves, joinTargetDay);
    },
    onSuccess: (_data, { moves }) => {
      if (moves.length === 1) confirmMove(moves[0], getStart(moves));
    }
  });

  const undoMove = useMutation({
    ...settleShown,
    mutationFn: ({ event, dueDate }: MovedEvent) =>
      patchTask(event.id, { dueDate: dueDate?.toISOString() ?? null }),
    onMutate: (move) => showMoved(queryClient, [move])
  });

  function confirmMove({ event, dueDate }: MovedEvent, startedAt: number): void {
    const title = `Moved to ${format(toLocalDate(toJstDateKey(dueDate!)), 'EEE, MMM d')}`;
    toast?.(event.title, {
      title,
      type: 'success',
      // Moving a repeating task may also clear older missed dates, which one step back cannot restore
      ...(!event.recurringPattern && {
        undo: {
          kind: 'move',
          key: event.id,
          taskId: event.id,
          name: event.title,
          title,
          startedAt,
          describe: (count) => `${count} tasks moved`,
          run: () =>
            undoMove.mutate({ event, dueDate: event.dueDate ? new Date(event.dueDate) : null })
        }
      })
    });
  }

  const changeOneDate = useMutation({
    onMutate: ({ event }) => forgetUndo?.([event.id]),
    mutationFn: async ({ event, values: { dueDate, ...rest } }: SeriesChange) => {
      await patchTask(event.id, rest);
      if (dueDate)
        await moveEvents({
          moves: [{ event, dueDate: new Date(dueDate) }],
          mergeMissed: false
        });
    },
    ...settle
  });

  const changeLaterDates = useMutation({
    onMutate: ({ event }) => forgetUndo?.([event.id]),
    mutationFn: async ({ event, values }: SeriesChange) => {
      const { dueDate, recurringPattern, recurringEndDate, ...rest } = values;
      const { data, error } = await api.api.tasks({ id: event.id }).split.post({
        effectiveDate: event.instanceDate!,
        newDueDate: dueDate ?? undefined,
        newPattern: recurringPattern ?? undefined,
        newEndDate: recurringEndDate
      });
      if (error || !data || 'error' in data) throw new Error('Failed to change the later dates');
      await patchTask(data.newTask.id, rest);
    },
    ...settle
  });

  const skipDate = useMutation({
    onMutate: (event) => forgetUndo?.([event.id]),
    mutationFn: async (event: CalendarEvent) => {
      const { error } = await api.api
        .tasks({ id: event.id })
        .instances({ date: event.instanceDate! })
        .put({ action: 'skip' });
      if (error) throw new Error(`Failed to skip "${event.title}"`);
    },
    ...settle
  });

  return {
    toggleTask,
    toggleHabits,
    createTask,
    updateTask,
    moveTasks,
    changeOneDate,
    changeLaterDates,
    skipDate
  };
}
