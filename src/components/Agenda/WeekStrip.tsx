import { useDroppable } from '@dnd-kit/core';
import { format } from 'date-fns';
import { css } from 'styled-system/css';
import { Grid } from 'styled-system/jsx';
import type { CalendarEvent } from '../../shared/types/calendar';
import { isOpen, toLocalDate } from './agendaEvents';

interface WeekStripProps {
  byDay: Record<string, CalendarEvent[]>;
  selectedDate: string;
  today: string;
  onSelectDate: (dateKey: string) => void;
}

const dayStyles = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '0.5',
  alignItems: 'center',
  borderColor: 'transparent',
  borderRadius: 'l2',
  borderWidth: '1px',
  minH: '14',
  py: '1.5',
  color: 'fg.muted',
  fontSize: 'xs',
  fontWeight: 'medium',
  fontVariantNumeric: 'tabular-nums',
  cursor: 'pointer',
  '& strong': { color: 'fg.default', fontSize: 'md', lineHeight: '1.2' },
  '&[aria-current=date] strong': { color: 'colorPalette.11' },
  '&[aria-pressed=true]': { borderColor: 'colorPalette.default', bg: 'colorPalette.3' },
  '&[data-over=true]': { outline: '2px solid', outlineColor: 'colorPalette.default' }
});

function StripDay({
  dateKey,
  openCount,
  isSelected,
  isToday,
  onSelect
}: {
  dateKey: string;
  openCount: number;
  isSelected: boolean;
  isToday: boolean;
  onSelect: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: dateKey });
  const date = toLocalDate(dateKey);

  return (
    <button
      ref={setNodeRef}
      type="button"
      data-over={isOver}
      aria-pressed={isSelected}
      aria-current={isToday ? 'date' : undefined}
      aria-label={`${format(date, 'EEEE, MMMM d')}, ${openCount} open`}
      className={dayStyles}
      onClick={onSelect}
    >
      <span>{format(date, 'EEE')}</span>
      <strong>{format(date, 'd')}</strong>
      <span>{openCount || '–'}</span>
    </button>
  );
}

export function WeekStrip({ byDay, selectedDate, today, onSelectDate }: WeekStripProps) {
  return (
    <Grid
      role="group"
      aria-label="Days of the week"
      zIndex="docked"
      position="sticky"
      top="var(--top-bar-height)"
      gap="1"
      gridTemplateColumns="repeat(7, minmax(44px, 1fr))"
      py="1"
      bg="bg.canvas"
      overflowX="auto"
    >
      {Object.entries(byDay).map(([dateKey, events]) => (
        <StripDay
          key={dateKey}
          dateKey={dateKey}
          openCount={events.filter(isOpen).length}
          isSelected={dateKey === selectedDate}
          isToday={dateKey === today}
          onSelect={() => onSelectDate(dateKey)}
        />
      ))}
    </Grid>
  );
}
