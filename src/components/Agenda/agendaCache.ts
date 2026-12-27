import { hashKey, type QueryClient, type QueryKey } from '@tanstack/react-query';
import type { CalendarEvent, Habit } from '../../shared/types/calendar';
import { isTaskCompleted } from '../../shared/utils/taskCompletion';
import { toJstDateKey } from '../../shared/utils/timezone';
import type { ListedTask } from '../Tasks/taskList';

export interface HabitToggle {
  habitId: string;
  date: string;
  completed: boolean;
}

export interface MovedEvent {
  event: CalendarEvent;
  dueDate: Date | null;
}

interface Patch<T> {
  queryKey: QueryKey;
  isSame: (a: T, b: T) => boolean;
  /** The fields to show now, or null to leave the item out */
  change: (item: T, key: QueryKey, items: T[]) => Partial<T> | null | undefined;
}

interface Change {
  queryHash: string;
  item: object;
  /** null while the item is left out */
  fields: Record<string, unknown> | null;
  before: Record<string, unknown>;
}

type Undo = () => void;

const MAX_REMEMBERED = 200;
const shownChanges = new WeakMap<QueryClient, Change[]>();

/**
 * Shows a change before it is saved. The returned undo gives back only the fields it changed. When
 * a later change of the same field exists, that one takes over the value to return to, so failed
 * changes end at the saved state in any order and never take back a change that was saved.
 */
async function patchQueries<T extends object>(
  queryClient: QueryClient,
  { queryKey, isSame, change }: Patch<T>
): Promise<Undo> {
  await queryClient.cancelQueries({ queryKey });
  const remembered = shownChanges.get(queryClient) ?? [];
  shownChanges.set(queryClient, remembered);

  const undos = queryClient.getQueriesData<T[]>({ queryKey }).flatMap(([key, items]) => {
    if (!Array.isArray(items)) return [];
    const queryHash = hashKey(key);
    const added: Change[] = [];
    const shown = items.flatMap((item) => {
      const fields = change(item, key, items);
      if (fields === undefined) return [item];
      const names = Object.keys(fields ?? {}) as Array<keyof T>;
      const before = Object.fromEntries(names.map((name) => [name, item[name]]));
      added.push({ queryHash, item, fields, before });
      return fields ? [{ ...item, ...fields }] : [];
    });
    if (added.length === 0) return [];
    remembered.push(...added);
    queryClient.setQueryData<T[]>(key, shown);

    return added.map((own) => () => {
      const isOwnItem = (item: object) => isSame(item as T, own.item as T);
      const index = remembered.indexOf(own);
      const later = index < 0 ? [] : remembered.slice(index + 1);
      if (index >= 0) remembered.splice(index, 1);

      const { fields, before } = own;
      const restored = Object.keys(before).filter((name) => {
        const next = later.find(
          (other) =>
            other.queryHash === queryHash &&
            isOwnItem(other.item) &&
            other.fields &&
            name in other.fields
        );
        if (next) next.before[name] = before[name];
        return !next;
      });

      queryClient.setQueryData<T[]>(key, (current) => {
        if (!current) return current;
        if (!fields) return current.some(isOwnItem) ? current : [...current, own.item as T];
        return current.map((item) => {
          if (!isOwnItem(item)) return item;
          const held = restored.filter((name) => item[name as keyof T] === fields[name]);
          return { ...item, ...Object.fromEntries(held.map((name) => [name, before[name]])) };
        });
      });
    });
  });

  remembered.splice(0, Math.max(0, remembered.length - MAX_REMEMBERED));
  return () => undos.forEach((undo) => undo());
}

const isSameInstance = (a: CalendarEvent, b: CalendarEvent) =>
  a.id === b.id && a.instanceDate === b.instanceDate;

const showInBoth = async (undos: Promise<Undo>[]): Promise<Undo> => {
  const done = await Promise.all(undos);
  return () => done.forEach((undo) => undo());
};

export const showCompleted = (queryClient: QueryClient, event: CalendarEvent, completed: boolean) =>
  showInBoth([
    patchQueries<CalendarEvent>(queryClient, {
      queryKey: ['calendar', 'events'],
      isSame: isSameInstance,
      change: (item) => (isSameInstance(item, event) ? { completed } : undefined)
    }),
    patchQueries<ListedTask>(queryClient, {
      queryKey: ['allTasks'],
      isSame: (a, b) => a.id === b.id,
      change: (task) => {
        const isListedDate = !task.recurringPattern || task.instanceDate === event.instanceDate;
        return task.id === event.id && isListedDate ? { completed } : undefined;
      }
    })
  ]);

export async function showMoved(
  queryClient: QueryClient,
  moves: MovedEvent[],
  joinsTargetDay = false
): Promise<Undo> {
  const undoEvents = await patchQueries<CalendarEvent>(queryClient, {
    queryKey: ['calendar', 'events'],
    isSame: isSameInstance,
    change: (item, _key, items) => {
      const move = moves.find(({ event }) => isSameInstance(item, event));
      if (!move) return undefined;
      const { dueDate } = move;
      const joinsOpenDate =
        joinsTargetDay &&
        dueDate &&
        item.recurringPattern &&
        items.some(
          (other) =>
            other.id === item.id &&
            other.instanceDate !== item.instanceDate &&
            other.dueDate &&
            !isTaskCompleted(other) &&
            toJstDateKey(other.dueDate) === toJstDateKey(dueDate)
        );
      return joinsOpenDate ? null : { dueDate: dueDate?.toISOString() };
    }
  });
  const undoList = await patchQueries<ListedTask>(queryClient, {
    queryKey: ['allTasks'],
    isSame: (a, b) => a.id === b.id,
    change: (task) => {
      const move = moves.find(({ event }) => event.id === task.id);
      if (!move) return undefined;
      const dueDate = move.dueDate?.toISOString();
      return task.recurringPattern ? { nextDueDate: dueDate } : { dueDate };
    }
  });
  return () => {
    undoEvents();
    undoList();
  };
}

export const showHabits = (queryClient: QueryClient, toggles: HabitToggle[]) =>
  patchQueries<Habit>(queryClient, {
    queryKey: ['habits'],
    isSame: (a, b) => a.id === b.id && a.checkDate === b.checkDate,
    change: (habit, key) => {
      const day = habit.checkDate ? String(habit.checkDate).slice(0, 10) : key[1];
      const toggle = toggles.find(({ habitId, date }) => habitId === habit.id && date === day);
      return toggle && { completedToday: toggle.completed };
    }
  });
