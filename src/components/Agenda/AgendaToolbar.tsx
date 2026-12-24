import { format } from 'date-fns';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { Box, HStack } from 'styled-system/jsx';
import { shiftDateKey } from '../../shared/utils/timezone';
import { Button } from '../ui/button';
import { IconButton } from '../ui/icon-button';
import { PageHeader } from '../ui/page-header';
import { describeDay, toLocalDate, weekStartKey, type AgendaViewMode } from './agendaEvents';

interface AgendaToolbarProps {
  selectedDate: string;
  today: string;
  viewMode: AgendaViewMode;
  isOrganizing: boolean;
  onSelectDate: (dateKey: string) => void;
  onViewModeChange: (viewMode: AgendaViewMode) => void;
  onAutoOrganize: () => void;
}

const HEIGHT = { base: '11', md: '8' } as const;

const describePage = (selectedDate: string, today: string, viewMode: AgendaViewMode) => {
  if (viewMode === 'week') {
    const weekStart = toLocalDate(weekStartKey(selectedDate));
    const title = `Week of ${format(weekStart, 'MMMM d')}`;
    return { title, documentTitle: title, description: format(weekStart, 'yyyy') };
  }
  const date = toLocalDate(selectedDate);
  const isThisYear = selectedDate.slice(0, 4) === today.slice(0, 4);
  return {
    title: format(date, isThisYear ? 'EEEE, MMMM d' : 'EEEE, MMMM d, yyyy'),
    documentTitle: selectedDate === today ? 'Today' : format(date, 'EEE, MMM d'),
    description: describeDay(selectedDate, today)
  };
};

export function AgendaToolbar({
  selectedDate,
  today,
  viewMode,
  isOrganizing,
  onSelectDate,
  onViewModeChange,
  onAutoOrganize
}: AgendaToolbarProps) {
  const step = viewMode === 'day' ? 1 : 7;

  return (
    <PageHeader
      {...describePage(selectedDate, today, viewMode)}
      actions={
        <>
          <HStack role="group" aria-label="View" gap="0.5" borderRadius="l2" p="0.5" bg="bg.muted">
            {(['day', 'week'] as const).map((mode) => (
              <Button
                key={mode}
                variant={viewMode === mode ? 'outline' : 'ghost'}
                size="xs"
                h={HEIGHT}
                aria-pressed={viewMode === mode}
                bg={{ _pressed: 'bg.default' }}
                onClick={() => onViewModeChange(mode)}
              >
                {mode === 'day' ? 'Day' : 'Week'}
              </Button>
            ))}
          </HStack>
          <HStack gap="1">
            <IconButton
              variant="ghost"
              size="xs"
              minW={HEIGHT}
              h={HEIGHT}
              onClick={() => onSelectDate(shiftDateKey(selectedDate, -step))}
              aria-label="Previous"
            >
              <ChevronLeft width="16" height="16" />
            </IconButton>
            <Button variant="outline" size="xs" h={HEIGHT} onClick={() => onSelectDate(today)}>
              Today
            </Button>
            <IconButton
              variant="ghost"
              size="xs"
              minW={HEIGHT}
              h={HEIGHT}
              onClick={() => onSelectDate(shiftDateKey(selectedDate, step))}
              aria-label="Next"
            >
              <ChevronRight width="16" height="16" />
            </IconButton>
          </HStack>
          <Button
            variant="ghost"
            size="xs"
            minW={HEIGHT}
            h={HEIGHT}
            onClick={onAutoOrganize}
            loading={isOrganizing}
            aria-label="Auto organize"
          >
            <Sparkles width="16" height="16" />
            <Box as="span" hideBelow="md">
              Auto organize
            </Box>
          </Button>
        </>
      }
    />
  );
}
