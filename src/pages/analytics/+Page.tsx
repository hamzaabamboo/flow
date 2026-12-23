import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  format,
  subDays,
  startOfDay,
  endOfDay,
  startOfMonth,
  startOfWeek,
  differenceInCalendarDays
} from 'date-fns';
import { Box, VStack, HStack, Grid } from '../../../styled-system/jsx';
import { Heading } from '../../components/ui/heading';
import { Text } from '../../components/ui/text';
import { Button } from '../../components/ui/button';
import { Spinner } from '../../components/ui/spinner';
import { useSpace } from '../../contexts/SpaceContext';
import { api } from '../../api/client';

type DateRange = 'today' | 'week' | 'month' | '7days' | '30days';

interface CompletionDay {
  date: string | Date;
  count: number;
  tasks: { id: string; title: string; priority?: string | null }[];
}

const PRIORITIES = ['urgent', 'high', 'medium', 'low', 'none'];

const RANGES: Record<DateRange, { label: string; getStart: (now: Date) => Date }> = {
  today: { label: 'Today', getStart: startOfDay },
  '7days': { label: 'Last 7 Days', getStart: (now) => startOfDay(subDays(now, 6)) },
  '30days': { label: 'Last 30 Days', getStart: (now) => startOfDay(subDays(now, 29)) },
  week: { label: 'This Week', getStart: (now) => startOfWeek(now) },
  month: { label: 'This Month', getStart: startOfMonth }
};

export default function AnalyticsPage() {
  const { currentSpace } = useSpace();
  const [dateRange, setDateRange] = useState<DateRange>('7days');

  const { startDate, endDate } = useMemo(() => {
    const now = new Date();
    return { startDate: RANGES[dateRange].getStart(now), endDate: endOfDay(now) };
  }, [dateRange]);

  const {
    data: analyticsData,
    isLoading,
    isError
  } = useQuery({
    queryKey: ['analytics', 'completions', startDate, endDate, currentSpace],
    refetchOnMount: 'always',
    queryFn: async () => {
      const startStr = format(startDate, 'yyyy-MM-dd');
      const endStr = format(endDate, 'yyyy-MM-dd');
      const { data, error } = await api.api.stats.analytics.completions.get({
        query: { startDate: startStr, endDate: endStr, space: currentSpace }
      });
      if (error) throw new Error('Failed to fetch completions');
      return data as unknown as { completions: CompletionDay[] };
    }
  });

  const stats = useMemo(() => {
    const days = (analyticsData?.completions ?? []).toSorted(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
    const total = days.reduce((sum, day) => sum + day.count, 0);
    const daysInRange = differenceInCalendarDays(endDate, startDate) + 1;

    const byPriority: Record<string, number> = {};
    for (const task of days.flatMap((day) => day.tasks)) {
      const priority = task.priority || 'none';
      byPriority[priority] = (byPriority[priority] ?? 0) + 1;
    }

    return { days, total, daysInRange, byPriority, avgPerDay: (total / daysInRange).toFixed(1) };
  }, [analyticsData, endDate, startDate]);

  return (
    <Box data-space={currentSpace} p={{ base: '2', md: '4' }}>
      <VStack gap="6" alignItems="stretch">
        <VStack gap="1" alignItems="start">
          <Heading size="2xl">Task Analytics</Heading>
          <Text color="fg.muted">Track your task completion statistics over time</Text>
        </VStack>

        <Box borderRadius="lg" w="full" p="4" bg="bg.muted">
          <VStack gap="3" alignItems="stretch">
            <Text fontWeight="medium">Date Range</Text>
            <HStack gap="2" flexWrap="wrap">
              {(Object.keys(RANGES) as DateRange[]).map((range) => (
                <Button
                  key={range}
                  variant={dateRange === range ? 'solid' : 'outline'}
                  size="sm"
                  onClick={() => setDateRange(range)}
                >
                  {RANGES[range].label}
                </Button>
              ))}
            </HStack>
            <Text fontSize="sm" color="fg.muted">
              {RANGES[dateRange].label}: {format(startDate, 'MMM d, yyyy')} -{' '}
              {format(endDate, 'MMM d, yyyy')}
            </Text>
          </VStack>
        </Box>

        {isLoading ? (
          <VStack gap="3" justifyContent="center" alignItems="center" minH="40vh" p="8">
            <Spinner size="lg" />
            <Text color="fg.muted">Loading analytics...</Text>
          </VStack>
        ) : isError ? (
          <VStack gap="3" justifyContent="center" alignItems="center" minH="40vh" p="8">
            <Text color="fg.destructive">
              Failed to load analytics data. Please try again later.
            </Text>
          </VStack>
        ) : (
          <>
            <Grid gap="4" w="full" columns={{ base: 1, sm: 3 }}>
              <Box borderRadius="lg" p="4" bg="bg.muted">
                <VStack gap="1" justifyContent="flex-start">
                  <Text color="fg.muted" fontSize="sm">
                    Total Completed
                  </Text>
                  <Text color="green.default" fontSize="2xl" fontWeight="bold">
                    {stats.total}
                  </Text>
                </VStack>
              </Box>
              <Box borderRadius="lg" p="4" bg="bg.muted">
                <VStack gap="1" justifyContent="flex-start">
                  <Text color="fg.muted" fontSize="sm">
                    Average Per Day
                  </Text>
                  <Text fontSize="2xl" fontWeight="bold">
                    {stats.avgPerDay}
                  </Text>
                </VStack>
              </Box>
              <Box borderRadius="lg" p="4" bg="bg.muted">
                <VStack gap="1" justifyContent="flex-start">
                  <Text color="fg.muted" fontSize="sm">
                    Days in Range
                  </Text>
                  <Text fontSize="2xl" fontWeight="bold">
                    {stats.daysInRange}
                  </Text>
                </VStack>
              </Box>
            </Grid>

            <Box borderRadius="lg" w="full" p="4" bg="bg.muted">
              <VStack gap="3" alignItems="stretch">
                <Heading size="md">Completions by Priority</Heading>
                <Grid gap="3" columns={{ base: 2, sm: 4 }}>
                  {PRIORITIES.filter((priority) => stats.byPriority[priority]).map((priority) => {
                    const bgMap: Record<string, string> = {
                      urgent: 'red.subtle',
                      high: 'orange.subtle',
                      medium: 'yellow.subtle',
                      low: 'gray.subtle'
                    };
                    const bgColor = bgMap[priority] || 'gray.subtle';
                    return (
                      <Box
                        key={priority}
                        borderRadius="md"
                        p="3"
                        style={{ backgroundColor: `var(--colors-${bgColor.replace('.', '-')})` }}
                      >
                        <VStack gap="1">
                          <Text fontSize="2xl" fontWeight="bold">
                            {stats.byPriority[priority]}
                          </Text>
                          <Text fontSize="sm" textTransform="capitalize">
                            {priority}
                          </Text>
                        </VStack>
                      </Box>
                    );
                  })}
                </Grid>
              </VStack>
            </Box>

            <Box borderRadius="lg" w="full" p="4" bg="bg.muted">
              <VStack gap="3" alignItems="stretch">
                <Heading size="md">Daily Breakdown</Heading>
                {stats.days.length > 0 ? (
                  <VStack gap="2" alignItems="stretch">
                    {stats.days.map(({ date, count }) => (
                      <HStack
                        key={String(date)}
                        justifyContent="space-between"
                        p="2"
                        borderRadius="md"
                        bg="bg.default"
                      >
                        <Text>{format(new Date(date), 'EEE, MMM d, yyyy')}</Text>
                        <Text fontWeight="bold" color="green.default">
                          {count} {count === 1 ? 'task' : 'tasks'}
                        </Text>
                      </HStack>
                    ))}
                  </VStack>
                ) : (
                  <Text color="fg.muted" textAlign="center" p="4">
                    No completed tasks in this date range
                  </Text>
                )}
              </VStack>
            </Box>
          </>
        )}
      </VStack>
    </Box>
  );
}
