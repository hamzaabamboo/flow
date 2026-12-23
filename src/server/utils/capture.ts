import type { tasks } from '../../../drizzle/schema';
import type { Database } from '../db';
import { syncTaskReminders } from '../services/task-completion';
import { getJstMsOfDay, jstToUtc } from '../../shared/utils/timezone';
import { wsManager } from '../websocket';
import { touchBoards } from './board-activity';

export interface CaptureDetails {
  description?: string;
  priority?: string;
  deadline?: string;
  labels?: string[];
  link?: string;
}

const DETAIL_KEYS = ['description', 'priority', 'deadline', 'labels', 'link'] as const;
const TITLE_LIMIT = 500;

const isFilled = (value: unknown) =>
  Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null && value !== '';

export function parseCaptureDate(value: unknown): Date | null {
  if (typeof value !== 'string' || !value) return null;

  const hasOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value);
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = isDateOnly
    ? jstToUtc(`${value}T00:00:00`)
    : hasOffset && value.includes('T')
      ? new Date(value)
      : jstToUtc(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

export function splitCaptureText(text: string): { title: string; description?: string } {
  const content = text.trim();
  const firstLine = content.split('\n', 1)[0].trim();
  if (firstLine === content && content.length <= TITLE_LIMIT) return { title: content };

  const title =
    firstLine.length <= TITLE_LIMIT ? firstLine : `${firstLine.slice(0, TITLE_LIMIT - 1)}…`;
  return { title, description: content };
}

export function encodeCaptureDetails(data: Record<string, unknown>): string | null {
  const filled = DETAIL_KEYS.filter((key) => isFilled(data[key]));
  if (filled.length === 0) return null;
  if (filled.length === 1 && filled[0] === 'description') return String(data.description);
  return JSON.stringify(Object.fromEntries(filled.map((key) => [key, data[key]])));
}

export function decodeCaptureDetails(item: {
  title: string;
  description: string | null;
}): CaptureDetails {
  const { title, description } = item;
  if (!description || description === title) return {};
  if (!description.startsWith('{')) return { description };

  try {
    const parsed = JSON.parse(description) as Record<string, unknown>;
    const isDetails = Object.keys(parsed).every((key) =>
      (DETAIL_KEYS as readonly string[]).includes(key)
    );
    return isDetails ? (parsed as CaptureDetails) : { description };
  } catch {
    return { description };
  }
}

export function captureTaskValues(
  details: CaptureDetails
): Pick<typeof tasks.$inferInsert, 'description' | 'priority' | 'dueDate' | 'labels' | 'metadata'> {
  return {
    description: details.description || null,
    priority: details.priority || null,
    dueDate: parseCaptureDate(details.deadline),
    labels: details.labels ?? [],
    metadata: details.link ? { link: details.link } : {}
  };
}

export async function announceCapturedTask(
  db: Database,
  task: typeof tasks.$inferSelect
): Promise<void> {
  const isAllDay = task.dueDate && getJstMsOfDay(task.dueDate) === 0;
  if (!isAllDay) await syncTaskReminders(db, task).catch(() => undefined);
  await touchBoards(db, [task.columnId]);
  wsManager.broadcastToUser(task.userId, {
    type: 'task-update',
    data: { taskId: task.id, columnId: task.columnId, action: 'created' }
  });
}
