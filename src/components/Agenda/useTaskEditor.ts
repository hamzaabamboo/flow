import { useState, type FormEvent } from 'react';
import { api } from '../../api/client';
import { useToaster } from '../../contexts/ToasterContext';
import type { Task } from '../../shared/types/board';
import type { CalendarEvent } from '../../shared/types/calendar';
import { pickTaskChanges, readTaskForm, type TaskFormValues } from '../Board/taskForm';
import { isSeriesInstance } from './agendaEvents';
import type { useAgendaMutations } from './useAgendaMutations';

type EditedTask = Task & { reminderMinutesBefore?: number | null };

interface Draft {
  task?: EditedTask;
  event?: CalendarEvent;
}

interface PendingMove {
  event: CalendarEvent;
  values: Partial<TaskFormValues>;
}

const toIso = (date: CalendarEvent['dueDate']) => (date ? new Date(date).toISOString() : undefined);

const CLOSE_ANIMATION_MS = 200;

export function useTaskEditor(actions: ReturnType<typeof useAgendaMutations>) {
  const { toast } = useToaster();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>({});
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);

  const close = () => {
    setOpen(false);
    setTimeout(() => setDraft({}), CLOSE_ANIMATION_MS);
  };
  const show = (next: Draft) => {
    setDraft(next);
    setOpen(true);
  };
  const saved = { onSuccess: close };

  const editTask = async (event: CalendarEvent) => {
    try {
      const { data, error } = await api.api.tasks({ id: event.id }).get();
      if (error || !data || 'error' in data) throw new Error('Task could not be read');
      show({ event, task: { ...data, dueDate: toIso(event.dueDate) } as unknown as EditedTask });
    } catch (error) {
      console.error('Failed to open task:', error);
      toast?.('Failed to open task', { type: 'error' });
    }
  };

  const createCopy = ({ title, description, dueDate, priority }: CalendarEvent) =>
    show({ task: { title, description, dueDate: toIso(dueDate), priority } as EditedTask });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const values = readTaskForm(e.currentTarget);
    const { event, task } = draft;

    if (!event || !task) {
      actions.createTask.mutate(values, saved);
      return;
    }
    const { dueDate, ...changes } = pickTaskChanges(values, task);
    if (!isSeriesInstance(event)) {
      actions.updateTask.mutate(
        { id: event.id, values: dueDate === undefined ? changes : { ...changes, dueDate } },
        saved
      );
      return;
    }
    if (!values.recurringPattern) {
      actions.updateTask.mutate(
        { id: event.id, values: { ...changes, dueDate: values.dueDate } },
        saved
      );
      return;
    }
    if (!values.dueDate) {
      toast?.('A repeating task needs a due date', { type: 'error' });
      return;
    }
    const { recurringPattern, recurringEndDate } = values;
    const seriesValues = {
      ...changes,
      dueDate: values.dueDate,
      recurringPattern,
      recurringEndDate
    };
    if (recurringPattern !== event.recurringPattern) {
      actions.changeLaterDates.mutate({ event, values: seriesValues }, saved);
      return;
    }
    if (values.dueDate !== toIso(event.dueDate)) {
      setPendingMove({ event, values: seriesValues });
      return;
    }
    actions.updateTask.mutate({ id: event.id, values: changes }, saved);
  };

  const finishMove = (change: 'changeOneDate' | 'changeLaterDates') => {
    if (!pendingMove) return;
    actions[change].mutate(pendingMove, saved);
    setPendingMove(null);
  };

  return {
    editTask,
    createCopy,
    dialog: {
      open,
      onOpenChange: (isOpen: boolean) => (isOpen ? setOpen(true) : close()),
      mode: draft.event ? ('edit' as const) : ('create' as const),
      task: draft.task,
      isSaving:
        actions.createTask.isPending ||
        actions.updateTask.isPending ||
        actions.changeOneDate.isPending ||
        actions.changeLaterDates.isPending,
      onSubmit: submit
    },
    moveDialog: {
      open: pendingMove !== null,
      title: pendingMove?.event.title ?? '',
      instanceDate: pendingMove?.event.instanceDate ?? '',
      onOneDate: () => finishMove('changeOneDate'),
      onLaterDates: () => finishMove('changeLaterDates'),
      onCancel: () => setPendingMove(null)
    }
  };
}
