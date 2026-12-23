import { nowInJst, getJstDateComponents, createJstDate } from '../../shared/utils/timezone';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const toDateKey = (date: Date) => {
  const { year, month, day } = getJstDateComponents(date);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

export function normalizeRecurringEndDate(value?: string | null): Date | null {
  if (!value) return null;
  if (DATE_ONLY.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    return createJstDate(year, month, day, 23, 59, 59);
  }
  return new Date(value);
}

export function getTodayJstDateString() {
  return toDateKey(nowInJst());
}

export function normalizeCompletionDate(instanceDate?: string) {
  if (!instanceDate) return getTodayJstDateString();
  if (DATE_ONLY.test(instanceDate)) return instanceDate;

  const parsed = new Date(instanceDate);
  return Number.isNaN(parsed.getTime()) ? getTodayJstDateString() : toDateKey(parsed);
}

export function resolveInstanceDate(value: string, anchor: Date | null): Date {
  if (!DATE_ONLY.test(value)) return new Date(value);

  const [year, month, day] = value.split('-').map(Number);
  const { hours, minutes } = anchor ? getJstDateComponents(anchor) : { hours: 0, minutes: 0 };
  return createJstDate(year, month, day, hours, minutes, 0);
}
