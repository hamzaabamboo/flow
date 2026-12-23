import { arrayMove } from '@dnd-kit/sortable';
import type { Column, Task } from '../../shared/types';

export type BoardLayout = Record<string, string[]>;

export function orderColumns<T extends { id: string }>(columns: T[], columnOrder?: string[]): T[] {
  const rank = new Map(columnOrder?.map((id, index) => [id, index]));
  return columns.toSorted(
    (a, b) => (rank.get(a.id) ?? columns.length) - (rank.get(b.id) ?? columns.length)
  );
}

export function buildLayout(columns: Column[], tasks: Task[]): BoardLayout {
  return Object.fromEntries(
    columns.map((column) => {
      const ids = tasks.filter((task) => task.columnId === column.id).map((task) => task.id);
      const placed = new Set((column.taskOrder ?? []).filter((id) => ids.includes(id)));
      return [column.id, [...placed, ...ids.filter((id) => !placed.has(id))]];
    })
  );
}

export function findColumnId(layout: BoardLayout, id: string): string | undefined {
  if (id in layout) return id;
  return Object.keys(layout).find((columnId) => layout[columnId].includes(id));
}

export function placeTask(
  layout: BoardLayout,
  taskId: string,
  overId: string,
  isBelow = false
): { columnId: string; taskIds: string[] } | null {
  const from = findColumnId(layout, taskId);
  const to = findColumnId(layout, overId);
  if (!from || !to || taskId === overId) return null;

  const target = layout[to];
  const overIndex = overId === to ? target.length : target.indexOf(overId);

  if (from === to) {
    const oldIndex = target.indexOf(taskId);
    const newIndex = Math.min(overIndex, target.length - 1);
    if (oldIndex === newIndex) return null;
    return { columnId: to, taskIds: arrayMove(target, oldIndex, newIndex) };
  }

  const index = isBelow && overId !== to ? overIndex + 1 : overIndex;
  return { columnId: to, taskIds: target.toSpliced(index, 0, taskId) };
}
