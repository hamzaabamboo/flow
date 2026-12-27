import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { css } from 'styled-system/css';
import type { CalendarEvent } from '../../shared/types/calendar';
import * as Card from '../ui/styled/card';
import * as Collapsible from '../ui/styled/collapsible';
import { Heading } from '../ui/heading';
import { Text } from '../ui/text';
import type { TaskHandlers } from './agendaEvents';
import { ShowAllButton } from './ShowAllButton';
import { TaskRows } from './TaskRows';

interface UpcomingTasksCardProps extends TaskHandlers {
  upcoming: CalendarEvent[];
  unscheduled: CalendarEvent[];
  onCarryOver: (tasks: CalendarEvent[], dateKey: string) => void;
}

const UNSCHEDULED_PREVIEW = 5;

const triggerStyles = css({
  display: 'flex',
  gap: '2',
  alignItems: 'center',
  borderRadius: 'l3',
  w: 'full',
  minH: '11',
  px: '3.5',
  cursor: 'pointer',
  _hover: { bg: 'bg.subtle' },
  '& svg': { ml: 'auto', color: 'fg.muted' },
  '&[data-state=open] svg': { transform: 'rotate(180deg)' }
});

export function UpcomingTasksCard({ upcoming, unscheduled, ...handlers }: UpcomingTasksCardProps) {
  const [showAll, setShowAll] = useState(false);

  if (upcoming.length + unscheduled.length === 0) return null;

  return (
    <Card.Root as="section" w="full" overflow="visible">
      <Collapsible.Root lazyMount unmountOnExit>
        <Collapsible.Trigger className={triggerStyles}>
          <Heading as="h2" fontSize="sm" fontWeight="semibold">
            Upcoming and unscheduled
          </Heading>
          <Text as="span" color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums">
            {upcoming.length + unscheduled.length}
          </Text>
          <ChevronDown width="16" height="16" aria-hidden />
        </Collapsible.Trigger>
        <Collapsible.Content
          overflow="visible"
          borderColor="border.subtle"
          borderTopWidth="1px"
          w="full"
        >
          <TaskRows {...handlers} events={upcoming} />
          <TaskRows
            {...handlers}
            events={showAll ? unscheduled : unscheduled.slice(0, UNSCHEDULED_PREVIEW)}
          />
          {unscheduled.length > UNSCHEDULED_PREVIEW && (
            <ShowAllButton
              expanded={showAll}
              label={`Show all ${unscheduled.length} tasks without a date`}
              onToggle={() => setShowAll(!showAll)}
            />
          )}
        </Collapsible.Content>
      </Collapsible.Root>
    </Card.Root>
  );
}
