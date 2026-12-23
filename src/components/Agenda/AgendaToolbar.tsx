import { format } from 'date-fns';
import { ChevronLeft, ChevronRight, Plus, Sparkles } from 'lucide-react';
import { Box, HStack, VStack } from 'styled-system/jsx';
import { shiftDateKey } from '../../shared/utils/timezone';
import { Button } from '../ui/button';
import { Heading } from '../ui/heading';
import { IconButton } from '../ui/icon-button';
import { Text } from '../ui/text';
import { toLocalDate, weekStartKey, type AgendaViewMode } from './agendaEvents';

interface AgendaToolbarProps {
  selectedDate: string;
  today: string;
  viewMode: AgendaViewMode;
  isOrganizing: boolean;
  onSelectDate: (dateKey: string) => void;
  onViewModeChange: (viewMode: AgendaViewMode) => void;
  onAutoOrganize: () => void;
  onNewTask: () => void;
}

const BUTTON_SIZE = { base: 'xs', sm: 'sm' } as const;

export function AgendaToolbar({
  selectedDate,
  today,
  viewMode,
  isOrganizing,
  onSelectDate,
  onViewModeChange,
  onAutoOrganize,
  onNewTask
}: AgendaToolbarProps) {
  const step = viewMode === 'day' ? 1 : 7;

  return (
    <HStack
      gap="3"
      justifyContent="space-between"
      alignItems="center"
      flexWrap={{ base: 'wrap', md: 'nowrap' }}
      width="100%"
    >
      <VStack flex="1" gap="1" alignItems="start" minW={{ base: 'full', md: 'auto' }}>
        <Heading size={{ base: 'xl', md: '2xl' }}>Agenda</Heading>
        <Text color="fg.muted" fontSize={{ base: 'xs', md: 'sm' }}>
          {viewMode === 'day'
            ? format(toLocalDate(selectedDate), 'EEEE, MMM d, yyyy')
            : `Week of ${format(toLocalDate(weekStartKey(selectedDate)), 'MMM d, yyyy')}`}
        </Text>
      </VStack>

      <HStack gap="2" justifyContent={{ base: 'flex-start', md: 'flex-end' }} flexWrap="wrap">
        <Button
          variant="outline"
          size={BUTTON_SIZE}
          onClick={onAutoOrganize}
          loading={isOrganizing}
          aria-label="Auto Organize"
        >
          <Sparkles width="16" height="16" />
          <Box display={{ base: 'none', sm: 'block' }}>Auto Organize</Box>
        </Button>

        <Button variant="solid" size={BUTTON_SIZE} onClick={onNewTask} aria-label="New Task">
          <Plus width="16" height="16" />
          <Box display={{ base: 'none', sm: 'block' }}>New Task</Box>
        </Button>

        <HStack gap="1">
          <Button
            variant={viewMode === 'day' ? 'solid' : 'ghost'}
            size={BUTTON_SIZE}
            onClick={() => onViewModeChange('day')}
          >
            Day
          </Button>
          <Button
            variant={viewMode === 'week' ? 'solid' : 'ghost'}
            size={BUTTON_SIZE}
            onClick={() => onViewModeChange('week')}
          >
            Week
          </Button>
        </HStack>

        <HStack gap="1">
          <IconButton
            variant="ghost"
            size={BUTTON_SIZE}
            onClick={() => onSelectDate(shiftDateKey(selectedDate, -step))}
            aria-label="Previous"
          >
            <ChevronLeft width="16" height="16" />
          </IconButton>
          <Button variant="ghost" size={BUTTON_SIZE} onClick={() => onSelectDate(today)}>
            Today
          </Button>
          <IconButton
            variant="ghost"
            size={BUTTON_SIZE}
            onClick={() => onSelectDate(shiftDateKey(selectedDate, step))}
            aria-label="Next"
          >
            <ChevronRight width="16" height="16" />
          </IconButton>
        </HStack>
      </HStack>
    </HStack>
  );
}
