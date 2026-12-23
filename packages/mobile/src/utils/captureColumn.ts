interface CaptureColumn {
  id: string;
  name: string;
}

const CAPTURE_COLUMN_NAMES = ['to do', 'todo', 'inbox', 'backlog'];
const DONE_COLUMN_NAMES = new Set(['done', 'completed']);

const normalize = (name: string) => name.trim().toLowerCase();

export function pickCaptureColumn(
  columns: CaptureColumn[],
  columnOrder: string[] = []
): CaptureColumn | undefined {
  for (const name of CAPTURE_COLUMN_NAMES) {
    const match = columns.find((column) => normalize(column.name) === name);
    if (match) return match;
  }

  const rank = (column: CaptureColumn) => {
    const index = columnOrder.indexOf(column.id);
    return index === -1 ? columnOrder.length : index;
  };
  const sorted = [...columns].sort((a, b) => rank(a) - rank(b));
  return sorted.find((column) => !DONE_COLUMN_NAMES.has(normalize(column.name))) ?? sorted[0];
}
