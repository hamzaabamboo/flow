import { useMemo, useState, type CSSProperties } from 'react';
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
import { css } from 'styled-system/css';
import { HStack, VStack } from 'styled-system/jsx';
import { ChoiceButton } from '../../components/Settings/ChoiceButton';
import { PageSection } from '../../components/Settings/PageSection';
import { PageLoadError, PageLoading } from '../../components/Settings/PageStatus';
import { StatGrid } from '../../components/Settings/StatGrid';
import { PageHeader } from '../../components/ui/page-header';
import { Text } from '../../components/ui/text';
import { useSpace } from '../../contexts/SpaceContext';
import { api } from '../../api/client';

type DateRange = 'today' | 'week' | 'month' | '7days' | '30days';

interface CompletionDay {
  date: string | Date;
  count: number;
  tasks: { id: string; title: string; priority?: string | null }[];
}

const row = css({
  display: 'flex',
  gap: '3',
  justifyContent: 'space-between',
  alignItems: 'center',
  borderColor: 'border.subtle',
  borderTopWidth: '1px',
  minH: '10',
  py: '1.5',
  px: '3.5',
  fontSize: 'sm',
  fontVariantNumeric: 'tabular-nums',
  _first: { borderTopWidth: '0' }
});

const track = css({
  flex: '1',
  borderRadius: 'full',
  h: '1.5',
  bg: 'bg.muted',
  overflow: 'hidden'
});

const bar = css({
  borderRadius: 'full',
  w: 'var(--share)',
  h: 'full',
  bg: 'colorPalette.9'
});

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
    isLoadingError,
    refetch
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

  const renderStats = () => {
    if (isLoading) return <PageLoading label="Loading analytics..." />;
    if (isLoadingError) {
      return (
        <PageLoadError
          message="Failed to load analytics data. Check your connection."
          onRetry={() => void refetch()}
        />
      );
    }
    return (
      <>
        <PageSection title="Summary">
          <StatGrid
            stats={[
              { label: 'Total Completed', value: stats.total },
              { label: 'Average Per Day', value: stats.avgPerDay },
              { label: 'Days in Range', value: stats.daysInRange }
            ]}
          />
        </PageSection>

        {stats.total > 0 && (
          <PageSection title="Completions by Priority">
            <ul>
              {PRIORITIES.filter((priority) => stats.byPriority[priority]).map((priority) => (
                <li key={priority} className={row}>
                  <Text w="16" fontSize="sm" textTransform="capitalize">
                    {priority}
                  </Text>
                  <div className={track} data-priority={priority}>
                    <div
                      className={bar}
                      style={
                        {
                          '--share': `${(stats.byPriority[priority] / stats.total) * 100}%`
                        } as CSSProperties
                      }
                    />
                  </div>
                  <Text minW="8" fontSize="sm" fontWeight="medium" textAlign="right">
                    {stats.byPriority[priority]}
                  </Text>
                </li>
              ))}
            </ul>
          </PageSection>
        )}

        <PageSection title="Daily Breakdown">
          {stats.days.length > 0 ? (
            <ul>
              {stats.days.map(({ date, count }) => (
                <li key={String(date)} className={row}>
                  <Text fontSize="sm">{format(new Date(date), 'EEE, MMM d, yyyy')}</Text>
                  <Text fontSize="sm" fontWeight="medium">
                    {count} {count === 1 ? 'task' : 'tasks'}
                  </Text>
                </li>
              ))}
            </ul>
          ) : (
            <Text py="6" px="3.5" color="fg.muted" fontSize="sm" textAlign="center">
              No completed tasks in this date range
            </Text>
          )}
        </PageSection>
      </>
    );
  };

  return (
    <VStack gap="4" alignItems="stretch" w="full" maxW="1180px">
      <PageHeader
        title="Task Analytics"
        documentTitle="Analytics"
        description="Track your task completion statistics over time"
      />

      <PageSection
        title="Date Range"
        meta={`${RANGES[dateRange].label}: ${format(startDate, 'MMM d, yyyy')} - ${format(endDate, 'MMM d, yyyy')}`}
      >
        <HStack role="group" aria-label="Range" gap="2" flexWrap="wrap" py="2.5" px="3.5">
          {(Object.keys(RANGES) as DateRange[]).map((range) => (
            <ChoiceButton
              key={range}
              pressed={dateRange === range}
              onClick={() => setDateRange(range)}
            >
              {RANGES[range].label}
            </ChoiceButton>
          ))}
        </HStack>
      </PageSection>

      {renderStats()}
    </VStack>
  );
}
