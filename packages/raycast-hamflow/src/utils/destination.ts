import type { Board, Column } from '../lib/types';

const CAPTURE_COLUMN_NAMES = ['to do', 'todo', 'inbox', 'backlog'];
const DONE_COLUMN_NAMES = new Set(['done', 'completed']);

const normalize = (name: string) => name.trim().toLowerCase();

export function sortedColumns(board?: Board): Column[] {
  if (!board) return [];

  const order = board.columnOrder ?? [];
  const rank = (column: Column) => {
    const index = order.indexOf(column.id);
    return index === -1 ? order.length : index;
  };
  return [...board.columns].sort((a, b) => rank(a) - rank(b));
}

export function captureColumn(board?: Board): Column | undefined {
  const columns = sortedColumns(board);

  for (const name of CAPTURE_COLUMN_NAMES) {
    const match = columns.find((column) => normalize(column.name) === name);
    if (match) return match;
  }
  return columns.find((column) => !DONE_COLUMN_NAMES.has(normalize(column.name))) ?? columns[0];
}
