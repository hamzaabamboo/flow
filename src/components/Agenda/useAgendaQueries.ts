import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import { useSpace } from '../../contexts/SpaceContext';
import type { CalendarEvent, Habit } from '../../shared/types/calendar';
import { getJstDayEnd, getJstDayStart } from '../../shared/utils/timezone';
import { visibleDateKeys, type AgendaViewMode } from './agendaEvents';

const STALE_AFTER_MS = 30 * 1000;

const toUnix = (date: Date) => Math.floor(date.getTime() / 1000);

export const agendaRange = (selectedDate: string, viewMode: AgendaViewMode) => {
  const dateKeys = visibleDateKeys(selectedDate, viewMode);
  return {
    firstDate: dateKeys[0],
    start: toUnix(getJstDayStart(dateKeys[0])),
    end: toUnix(getJstDayEnd(dateKeys[dateKeys.length - 1]))
  };
};

export function useAgendaQueries(selectedDate: string, viewMode: AgendaViewMode) {
  const { currentSpace } = useSpace();
  const { firstDate, start, end } = agendaRange(selectedDate, viewMode);

  const events = useQuery<CalendarEvent[]>({
    queryKey: ['calendar', 'events', firstDate, viewMode, currentSpace],
    queryFn: async () => {
      const query = new URLSearchParams({
        start: String(start),
        end: String(end),
        space: currentSpace,
        ...(viewMode === 'day'
          ? { includeOverdue: 'true', includeUpcoming: 'true', includeNoDueDate: 'true' }
          : {})
      });
      const response = await fetch(`/api/calendar/events?${query}`, { credentials: 'include' });
      if (!response.ok) throw new Error('Failed to fetch events');
      return response.json();
    },
    staleTime: STALE_AFTER_MS,
    refetchOnWindowFocus: true
  });

  const habits = useQuery<Habit[]>({
    queryKey: ['habits', firstDate, currentSpace, viewMode],
    queryFn: async () => {
      const { data, error } = await api.api.habits.get({
        query: { date: firstDate, space: currentSpace, view: viewMode }
      });
      if (error) throw new Error('Failed to fetch habits');
      return data as unknown as Habit[];
    },
    staleTime: STALE_AFTER_MS,
    refetchOnWindowFocus: true
  });

  return { events, habits };
}
