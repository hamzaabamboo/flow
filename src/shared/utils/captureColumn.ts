import { isColumnDone } from './taskCompletion';

const CAPTURE_COLUMN_NAMES = ['to do', 'todo', 'inbox', 'backlog'];

export function sortColumns<T extends { id: string }>(columns: T[], columnOrder?: string[]): T[] {
  if (!columnOrder?.length) return columns;

  const rank = (column: T) => {
    const index = columnOrder.indexOf(column.id);
    return index === -1 ? columnOrder.length : index;
  };
  return columns.toSorted((a, b) => rank(a) - rank(b));
}

export function pickCaptureColumn<T extends { name: string }>(columns: T[]): T | undefined {
  for (const name of CAPTURE_COLUMN_NAMES) {
    const match = columns.find((column) => column.name.trim().toLowerCase() === name);
    if (match) return match;
  }
  return columns.find((column) => !isColumnDone(column.name)) ?? columns[0];
}
