import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import type { CalendarEvent } from '../../shared/types/calendar';
import { isEventTask } from '../../shared/utils/ownerAnswer';
import { Button } from '../ui/button';
import { canCarryOver, daysOverdue, latestPerSeries, type TaskHandlers } from './agendaEvents';
import { AgendaSection } from './AgendaSection';
import { CarryOverControls } from './CarryOverControls';
import { ShowAllButton } from './ShowAllButton';
import { TaskRows } from './TaskRows';

interface OverdueTasksCardProps extends TaskHandlers {
  overdueTasks: CalendarEvent[];
  onCarryOver: (tasks: CalendarEvent[], dateKey: string) => void;
  isCarryingOver?: boolean;
}

const PREVIEW_ROWS = 4;

const count = (total: number, noun: string) => `${total} ${noun}${total === 1 ? '' : 's'}`;

export function OverdueTasksCard({
  overdueTasks,
  onCarryOver,
  isCarryingOver,
  ...handlers
}: OverdueTasksCardProps) {
  const [showCarryOverAll, setShowCarryOverAll] = useState(false);
  const [showAll, setShowAll] = useState(false);

  if (overdueTasks.length === 0) return null;

  const movableTasks = latestPerSeries(overdueTasks.filter(canCarryOver));
  const missedRepeats = overdueTasks.filter(canCarryOver).length - movableTasks.length;
  const keptEvents = overdueTasks.filter(isEventTask).length;
  const oldest = Math.max(...overdueTasks.map((event) => daysOverdue(event)));
  const description = [
    'Choose the new day. A task keeps its time of day while that is still ahead.',
    missedRepeats > 0 && 'Of a repeating task only the latest missed date moves.',
    keptEvents === 1 && '1 event keeps its own date.',
    keptEvents > 1 && `${keptEvents} events keep their own dates.`
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <AgendaSection
      title="Overdue"
      meta={`${overdueTasks.length}, oldest ${count(oldest, 'day')}`}
      actions={
        movableTasks.length > 0 && (
          <Button
            variant="outline"
            colorPalette="red"
            size="xs"
            h={{ base: '11', md: '8' }}
            onClick={() => setShowCarryOverAll(true)}
          >
            <ArrowRight width="16" height="16" />
            Carry over all
          </Button>
        )
      }
    >
      <TaskRows
        {...handlers}
        events={showAll ? overdueTasks : overdueTasks.slice(0, PREVIEW_ROWS)}
        onCarryOver={onCarryOver}
      />
      {overdueTasks.length > PREVIEW_ROWS && (
        <ShowAllButton
          expanded={showAll}
          label={`Show all ${overdueTasks.length}`}
          onToggle={() => setShowAll(!showAll)}
        />
      )}
      <CarryOverControls
        open={showCarryOverAll}
        onOpenChange={setShowCarryOverAll}
        onCarryOver={(dateKey) => onCarryOver(movableTasks, dateKey)}
        isCarryingOver={isCarryingOver}
        title={`Carry over ${count(movableTasks.length, 'task')}`}
        description={description}
      />
    </AgendaSection>
  );
}
