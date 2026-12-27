import {
  createJstDate,
  getJstDateComponents,
  getJstDayEnd,
  toJstDateKey
} from '../../shared/utils/timezone';
import { badRequest } from './errors';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export const ifSent = <T, R>(value: T | undefined, parse: (value: T) => R) =>
  value === undefined ? undefined : parse(value);

export function normalizeRecurringEndDate(value?: string | null): Date | null {
  if (!value) return null;
  return DATE_ONLY.test(value) ? getJstDayEnd(value) : new Date(value);
}

export function normalizeCompletionDate(instanceDate?: string): string {
  if (instanceDate && DATE_ONLY.test(instanceDate)) return instanceDate;

  const parsed = instanceDate ? new Date(instanceDate) : new Date();
  if (Number.isNaN(parsed.getTime())) throw badRequest('Invalid instance date');
  return toJstDateKey(parsed);
}

export function resolveInstanceDate(value: string, anchor: Date | null): Date {
  if (!DATE_ONLY.test(value)) return new Date(value);

  const [year, month, day] = value.split('-').map(Number);
  const { hours, minutes } = anchor ? getJstDateComponents(anchor) : { hours: 0, minutes: 0 };
  return createJstDate(year, month, day, hours, minutes, 0);
}
