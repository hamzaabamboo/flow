import type { CalendarEvent } from '../../shared/types/calendar';
import { isTaskCompleted } from '../../shared/utils/taskCompletion';
import { getJstDateComponents, toJstDayNumber } from '../../shared/utils/timezone';
import { formatEventTime, isPastDue } from '../Agenda/agendaEvents';

export type DueTone = 'late' | 'today' | 'plain';

const describeDistance = (event: CalendarEvent, days: number, isLate: boolean) => {
  if (isTaskCompleted(event)) return null;
  if (days < 0) return isLate ? `${-days}d\u00a0overdue` : null;
  if (isLate) return 'Overdue';
  if (days === 0) return 'Today';
  return days === 1 ? 'Tomorrow' : `in\u00a0${days}d`;
};

export function describeDue(event: CalendarEvent, now: Date): { text: string; tone: DueTone } {
  if (!event.dueDate) return { text: 'No date', tone: 'plain' };

  const due = new Date(event.dueDate);
  const isLate = isPastDue(event, now);
  const distance = describeDistance(event, toJstDayNumber(due) - toJstDayNumber(now), isLate);
  const isOtherYear = getJstDateComponents(due).year !== getJstDateComponents(now).year;
  const date = due
    .toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: isOtherYear && !distance ? 'numeric' : undefined,
      timeZone: 'Asia/Tokyo'
    })
    .replace(', ', ' ');

  return {
    text: [[date, formatEventTime(event)].filter(Boolean).join(' '), distance]
      .filter(Boolean)
      .join(' · '),
    tone: isLate ? 'late' : distance === 'Today' ? 'today' : 'plain'
  };
}
