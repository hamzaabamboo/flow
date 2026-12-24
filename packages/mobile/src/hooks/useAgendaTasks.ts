import { useQuery } from '@tanstack/react-query';
import { format, startOfDay, endOfDay, startOfWeek, endOfWeek } from 'date-fns';
import { useRouter } from 'expo-router';
import { useSpaceStore } from '@/store/spaceStore';
import { api, handle401 } from '@/api/client';
import type { CalendarEvent } from '@/types';

type ApiEvent = Omit<CalendarEvent, 'instanceDate'> & { instanceDate?: string | Date };

const toUnixSeconds = (date: Date) => Math.floor(date.getTime() / 1000).toString();

const toDateKey = (date?: string | Date) =>
  date instanceof Date ? date.toISOString().slice(0, 10) : date;

export const useAgendaTasks = (view: 'day' | 'week', date: Date = new Date()) => {
  const { currentSpace } = useSpaceStore();
  const router = useRouter();

  const startDate = view === 'day' ? startOfDay(date) : startOfWeek(date);
  const endDate = view === 'day' ? endOfDay(date) : endOfWeek(date);

  return useQuery({
    queryKey: ['agenda', view, format(date, 'yyyy-MM-dd'), currentSpace],
    queryFn: async (): Promise<CalendarEvent[]> => {
      const { data, error } = await api.api.calendar.events.get({
        query: {
          start: toUnixSeconds(startDate),
          end: toUnixSeconds(endDate),
          space: currentSpace,
          includeOverdue: 'true'
        }
      });

      if (error) {
        if (error.status === 401) {
          await handle401();
          router.replace('/(auth)/login');
          throw new Error('Session expired, please login again');
        }
        throw new Error(`Failed to fetch agenda: ${error.status}`);
      }

      return ((data ?? []) as unknown as ApiEvent[]).map((event) => ({
        ...event,
        instanceDate: toDateKey(event.instanceDate)
      }));
    },
    enabled: !!currentSpace,
    retry: (failureCount, error) => !error.message.includes('Session expired') && failureCount < 3
  });
};
