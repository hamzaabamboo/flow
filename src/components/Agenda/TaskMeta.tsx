import { FileText, Flag, Ticket } from 'lucide-react';
import type { ReactNode } from 'react';
import { styled } from 'styled-system/jsx';
import type { CalendarEvent } from '../../shared/types/calendar';
import {
  isDeclined,
  isProvisional,
  isTicketSecured,
  readableLabels
} from '../../shared/utils/ownerAnswer';
import { priorityConfig, type Priority } from '../../utils/priority';

const VISIBLE_LABELS = 2;

const Chip = styled('span', {
  base: {
    display: 'inline-flex',
    gap: '1',
    alignItems: 'center',
    borderRadius: 'l1',
    h: '5',
    px: '1.5',
    color: 'fg.muted',
    fontSize: 'xs',
    fontWeight: 'medium',
    whiteSpace: 'nowrap',
    bg: 'bg.muted'
  },
  variants: {
    kind: {
      plain: {},
      secured: { color: 'green.12', bg: 'green.3' },
      provisional: {
        borderColor: 'border.default',
        borderStyle: 'dashed',
        borderWidth: '1px',
        bg: 'transparent'
      }
    }
  }
});

const PriorityText = styled('span', {
  base: {
    display: 'inline-flex',
    gap: '1',
    alignItems: 'center',
    color: 'fg.muted',
    fontSize: 'xs',
    fontWeight: 'medium',
    '&[data-level=urgent]': { color: 'red.11' },
    '&[data-level=high]': { color: 'orange.11' }
  }
});

interface TaskMetaProps {
  event: CalendarEvent;
  extraBadges?: ReactNode;
  isBrief?: boolean;
}

export function TaskMeta({ event, extraBadges, isBrief = false }: TaskMetaProps) {
  const priority = priorityConfig[event.priority as Priority];
  const isPressing = event.priority === 'urgent' || event.priority === 'high';
  const labels = readableLabels(event);
  const place = [event.boardName, event.columnName].filter(Boolean).join(' › ');

  return (
    <>
      {priority && (
        <PriorityText data-level={event.priority}>
          {isPressing && <Flag width="12" height="12" />}
          {priority.label}
        </PriorityText>
      )}
      {isProvisional(event.title) && <Chip kind="provisional">Provisional</Chip>}
      {isTicketSecured(event) && !isDeclined(event) && (
        <Chip kind="secured" title="Ticket secured">
          <Ticket width="12" height="12" />
          {isBrief ? 'Secured' : 'Ticket secured'}
        </Chip>
      )}
      {isDeclined(event) && <Chip>Not going</Chip>}
      {!isBrief && (
        <>
          {event.externalCalendarName && <Chip>{event.externalCalendarName}</Chip>}
          {event.noteId && (
            <Chip>
              <FileText width="12" height="12" />
              Note
            </Chip>
          )}
          <styled.span display={{ base: 'none', md: 'contents' }}>
            {labels.slice(0, VISIBLE_LABELS).map((label) => (
              <Chip key={label}>{label}</Chip>
            ))}
            {labels.length > VISIBLE_LABELS && (
              <Chip title={labels.slice(VISIBLE_LABELS).join(', ')}>
                +{labels.length - VISIBLE_LABELS}
              </Chip>
            )}
            {extraBadges ??
              (place && (
                <styled.span
                  maxW="56"
                  color="fg.muted"
                  textOverflow="ellipsis"
                  fontSize="xs"
                  whiteSpace="nowrap"
                  overflow="hidden"
                >
                  {place}
                </styled.span>
              ))}
          </styled.span>
        </>
      )}
    </>
  );
}
