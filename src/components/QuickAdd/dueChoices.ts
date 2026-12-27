import { format } from 'date-fns';
import { jstToUtc, getJstMsOfDay, shiftDateKey, toJstDateKey } from '../../shared/utils/timezone';

export type DueChoice = 'today' | 'tonight' | 'tomorrow' | 'next-week' | 'custom';

export interface DueValue {
  choice: DueChoice | null;
  date: string;
  time: string;
}

export const DUE_CHOICES: Array<{ value: DueChoice; label: string }> = [
  { value: 'today', label: 'Today 9 AM' },
  { value: 'tonight', label: 'Tonight 8 PM' },
  { value: 'tomorrow', label: 'Tomorrow 9 AM' },
  { value: 'next-week', label: 'Next week' },
  { value: 'custom', label: 'Custom' }
];

const PRESETS: Record<Exclude<DueChoice, 'custom'>, { days: number; time: string }> = {
  today: { days: 0, time: '09:00' },
  tonight: { days: 0, time: '20:00' },
  tomorrow: { days: 1, time: '09:00' },
  'next-week': { days: 7, time: '09:00' }
};

const isPast = (time: string) => jstToUtc(`${toJstDateKey(new Date())}T${time}:00`) <= new Date();

export const listDueChoices = () =>
  DUE_CHOICES.filter(({ value }) => value !== 'tonight' || !isPast(PRESETS.tonight.time)).map(
    (choice) =>
      choice.value === 'today' && isPast(PRESETS.today.time)
        ? { ...choice, label: 'Today' }
        : choice
  );

const pad = (value: number) => String(value).padStart(2, '0');

export const NO_DUE: DueValue = { choice: null, date: '', time: '' };

export function chooseDue(choice: DueChoice, current: DueValue = NO_DUE): DueValue {
  const today = toJstDateKey(new Date());
  if (choice === 'custom') return { ...current, choice, date: current.date || today };

  const { days, time } = PRESETS[choice];
  return { choice, date: shiftDateKey(today, days), time: days === 0 && isPast(time) ? '' : time };
}

export const dueOn = (date: string): DueValue => ({ choice: 'custom', date, time: '' });

export function readDue(iso: string): DueValue {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return NO_DUE;

  const minutes = Math.floor(getJstMsOfDay(date) / 60_000);
  const time = minutes ? `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}` : '';
  return { choice: 'custom', date: toJstDateKey(date), time };
}

export const describeDueValue = ({ choice, date, time }: DueValue): string =>
  choice && date
    ? `due ${format(new Date(`${date}T00:00:00`), 'EEE, MMM d')}${time ? ` ${time}` : ''}`
    : 'no date';

export const toDueDate = ({ choice, date, time }: DueValue): string | null =>
  choice && date ? jstToUtc(`${date}T${time || '00:00'}:00`).toISOString() : null;
