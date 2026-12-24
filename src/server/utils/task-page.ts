import { and, asc, desc, eq, gt, lt, or, sql, type SQL } from 'drizzle-orm';
import { tasks } from '../../../drizzle/schema';
import { badRequest } from './errors';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// The database keeps microseconds and JavaScript only milliseconds, so both sides compare milliseconds
const updatedAtMs = sql<string>`date_trunc('milliseconds', ${tasks.updatedAt})`;

export const isUuid = (value: string) => UUID.test(value);

export const encodeCursor = ({ updatedAt, id }: { updatedAt: Date; id: string }) =>
  Buffer.from(`${updatedAt.toISOString()}|${id}`).toString('base64url');

function decodeCursor(cursor: string) {
  const [updatedAt = '', id = ''] = Buffer.from(cursor, 'base64url').toString().split('|');
  if (Number.isNaN(Date.parse(updatedAt)) || !isUuid(id)) throw badRequest('Invalid cursor');
  return { updatedAt: new Date(updatedAt).toISOString(), id };
}

export function pageOrder(ascending: boolean): SQL[] {
  const direction = ascending ? asc : desc;
  return [direction(updatedAtMs), direction(tasks.id)];
}

export function afterCursor(cursor: string, ascending: boolean): SQL | undefined {
  const { updatedAt, id } = decodeCursor(cursor);
  const beyond = ascending ? gt : lt;
  const time = sql`${updatedAt}::timestamp`;
  return or(beyond(updatedAtMs, time), and(eq(updatedAtMs, time), beyond(tasks.id, id)));
}
