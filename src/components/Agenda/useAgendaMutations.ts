import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { api } from '../../api/client';
import { useToaster } from '../../contexts/ToasterContext';
import { refreshTaskViews } from '../../shared/queryKeys';
import type { CalendarEvent } from '../../shared/types/calendar';
import { isTaskCompleted } from '../../shared/utils/taskCompletion';
import { toJstDateKey } from '../../shared/utils/timezone';
import type { TaskFormValues } from '../Board/taskForm';
import { isSeriesInstance, toLocalDate } from './agendaEvents';

const EVENTS_KEY = ['calendar', 'events'];

export interface HabitToggle {
  habitId: string;
  date: string;
  completed: boolean;
}

export interface MovedEvent {
  event: CalendarEvent;
  dueDate: Date;
}

interface ToggledEvent extends CalendarEvent {
  returnToColumnId?: string;
}

interface SeriesChange {
  event: CalendarEvent;
  values: Partial<TaskFormValues>;
}

const isSameInstance = (a: CalendarEvent, b: CalendarEvent) =>
  a.id === b.id && a.instanceDate === b.instanceDate;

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
      dueDate: dueDate.toISOString()
    })),
    ...options
  });
  if (error) throw new Error('Failed to move task');
};

export function useAgendaMutations() {
  const queryClient = useQueryClient();
  const { toast } = useToaster();
  const refresh = () => {
    void refreshTaskViews(queryClient);
  };
  const showError = (error: Error) =>
    toast?.(
      error instanceof TypeError ? 'No connection. The change was not saved' : error.message,
      {
        type: 'error'
      }
    );
  const settle = { onError: showError, onSettled: refresh };

  const toggleTask = useMutation({
    mutationFn: async (event: ToggledEvent) => {
      const { error } = await api.api.tasks({ id: event.id }).patch(
        event.returnToColumnId
          ? { columnId: event.returnToColumnId }
          : {
              completed: !isTaskCompleted(event),
              ...(event.instanceDate && { instanceDate: event.instanceDate })
            }
      );
      if (error) throw new Error(`Failed to update "${event.title}"`);
    },
    onMutate: async (event) => {
      await queryClient.cancelQueries({ queryKey: EVENTS_KEY });
      const previous = queryClient.getQueriesData<CalendarEvent[]>({ queryKey: EVENTS_KEY });
      const completed = !isTaskCompleted(event);
      queryClient.setQueriesData<CalendarEvent[]>({ queryKey: EVENTS_KEY }, (events) =>
        events?.map((item) => (isSameInstance(item, event) ? { ...item, completed } : item))
      );
      return previous;
    },
    onError: (error, _event, previous) => {
      previous?.forEach(([key, events]) => queryClient.setQueryData(key, events));
      showError(error);
    },
    onSuccess: (_data, event) => {
      if (!isTaskCompleted(event)) offerUndo(event);
    },
    onSettled: refresh
  });

  function offerUndo(event: CalendarEvent): void {
    toast?.(event.title, {
      title: 'Task completed',
      type: 'success',
      action: {
        label: 'Undo',
        onClick: () =>
          toggleTask.mutate({
            ...event,
            completed: true,
            returnToColumnId: event.recurringPattern ? undefined : event.columnId
          })
      }
    });
  }

  const toggleHabits = useMutation({
    mutationFn: async (toggles: HabitToggle[]) => {
      const results = await Promise.all(
        toggles.map(({ habitId, date, completed }) =>
          api.api.habits({ id: habitId }).log.post({ date, completed })
        )
      );
      if (results.some(({ error }) => error)) throw new Error('Failed to update habit');
    },
    onError: showError,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['habits'] });
      void queryClient.invalidateQueries({ queryKey: ['stats'] });
    }
  });

  const createTask = useMutation({
    mutationFn: async (values: TaskFormValues) => {
      const { error } = await api.api.tasks.post(values);
      if (error) throw new Error('Failed to create task');
    },
    ...settle
  });

  const updateTask = useMutation({
    mutationFn: ({ id, values }: { id: string; values: Partial<TaskFormValues> }) =>
      patchTask(id, values),
    ...settle
  });

  const moveTasks = useMutation({
    mutationFn: (options: EventMoves) => moveEvents(options),
    ...settle,
    onSuccess: (_data, { moves }) => {
      if (moves.length === 1) confirmMove(moves[0]);
    }
  });

  function confirmMove({ event, dueDate }: MovedEvent): void {
    toast?.(event.title, {
      title: `Moved to ${format(toLocalDate(toJstDateKey(dueDate)), 'EEE, MMM d')}`,
      type: 'success',
      // Moving a repeating task may also clear older missed dates, which one step back cannot restore
      ...(!event.recurringPattern && {
        action: {
          label: 'Undo',
          onClick: () =>
            updateTask.mutate({
              id: event.id,
              values: { dueDate: event.dueDate ? new Date(event.dueDate).toISOString() : null }
            })
        }
      })
    });
  }

  const changeOneDate = useMutation({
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
