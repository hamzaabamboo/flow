import type { MouseEvent } from 'react';
import {
  ArrowRight,
  Bot,
  Calendar,
  FileText,
  Flag,
  Mail,
  MessageCircle,
  Trash2
} from 'lucide-react';
import { css } from 'styled-system/css';
import { Box, HStack, VStack } from 'styled-system/jsx';
import { Badge } from '../../components/ui/badge';
import { Checkbox } from '../../components/ui/checkbox';
import { IconButton } from '../../components/ui/icon-button';
import { LinkifiedText } from '../../components/ui/linkified-text';
import { Text } from '../../components/ui/text';
import { APP_TIMEZONE } from '../../shared/constants';
import type { InboxItem } from '../../shared/types/misc';
import { priorityConfig, type Priority } from '../../utils/priority';

export type InboxEntry = InboxItem & {
  priority?: string | null;
  deadline?: string | null;
  labels?: string[];
  link?: string | null;
};

const SOURCES: Record<string, { label: string; icon: typeof FileText }> = {
  command: { label: 'Command', icon: MessageCircle },
  hambot: { label: 'HamBot', icon: Bot },
  email: { label: 'Email', icon: Mail },
  manual: { label: 'Added by hand', icon: FileText }
};

const formatDay = (value: string) =>
  new Date(value).toLocaleDateString('en-US', {
    timeZone: APP_TIMEZONE,
    month: 'short',
    day: 'numeric'
  });

const formatDeadline = (deadline: string) => {
  const date = new Date(deadline);
  if (Number.isNaN(date.getTime())) return deadline;

  const time = date.toLocaleTimeString('en-GB', {
    timeZone: APP_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit'
  });
  const day = date.toLocaleDateString('en-US', {
    timeZone: APP_TIMEZONE,
    weekday: 'short',
    month: 'short',
    day: 'numeric'
  });
  return time === '00:00' ? day : `${day} · ${time}`;
};

const row = css({
  borderColor: 'border.subtle',
  borderBottomWidth: '1px',
  cursor: 'pointer',
  _hover: { bg: 'bg.subtle' },
  _last: { borderBottomWidth: '0' },
  '&[data-selected=true]': { bg: 'colorPalette.a3' }
});

const stopPropagation = (e: MouseEvent) => e.stopPropagation();

interface InboxRowProps {
  item: InboxEntry;
  isSelected: boolean;
  onToggle: () => void;
  onMove: () => void;
  onDelete: () => void;
}

export function InboxRow({ item, isSelected, onToggle, onMove, onDelete }: InboxRowProps) {
  const source = SOURCES[item.source] ?? { label: item.source, icon: FileText };
  const priority = priorityConfig[item.priority as Priority];
  const isPressing = item.priority === 'urgent' || item.priority === 'high';

  return (
    <HStack
      className={row}
      role="listitem"
      data-selected={isSelected}
      onClick={onToggle}
      gap={{ base: '1', lg: '2.5' }}
      alignItems="center"
      minH={{ base: '14', lg: '10' }}
      py="1.5"
      px={{ base: '1', lg: '3.5' }}
    >
      <HStack
        justifyContent="center"
        flexShrink="0"
        w={{ base: '11', lg: 'auto' }}
        h={{ base: '11', lg: 'auto' }}
      >
        <Checkbox
          checked={isSelected}
          onCheckedChange={onToggle}
          onClick={stopPropagation}
          aria-label={`Select ${item.title}`}
        />
      </HStack>

      <VStack flex="1" gap="1" alignItems="flex-start" minW="0" py="0.5">
        <Text
          fontSize={{ base: 'md', lg: 'sm' }}
          fontWeight="medium"
          lineClamp={2}
          overflowWrap="anywhere"
        >
          {item.title}
        </Text>
        {item.description && (
          <LinkifiedText
            color="fg.muted"
            fontSize="xs"
            whiteSpace="pre-wrap"
            lineClamp={4}
            overflowWrap="anywhere"
          >
            {item.description}
          </LinkifiedText>
        )}
        {item.link && (
          <LinkifiedText fontSize="xs" lineClamp={1} wordBreak="break-all">
            {item.link}
          </LinkifiedText>
        )}
        <HStack columnGap="2" rowGap="1" flexWrap="wrap" color="fg.muted" fontSize="xs">
          <HStack gap="1">
            <source.icon width="13" height="13" aria-hidden />
            {[source.label, formatDay(item.createdAt)].filter(Boolean).join(' · ')}
          </HStack>
          {item.deadline && (
            <Badge size="sm" variant="outline">
              <Calendar width="12" height="12" aria-hidden />
              Due {formatDeadline(item.deadline)}
            </Badge>
          )}
          {priority && (
            <HStack
              gap="1"
              data-level={item.priority}
              fontWeight="medium"
              css={{
                '&[data-level=urgent]': { color: 'red.11' },
                '&[data-level=high]': { color: 'orange.11' }
              }}
            >
              {isPressing && <Flag width="12" height="12" aria-hidden />}
              {priority.label}
            </HStack>
          )}
          {item.labels?.map((label) => (
            <Badge key={label} size="sm" variant="subtle">
              {label}
            </Badge>
          ))}
        </HStack>
      </VStack>

      <Box display="flex" onClick={stopPropagation} flexShrink="0">
        <IconButton
          onClick={onMove}
          variant="ghost"
          size="sm"
          aria-label="Move to board"
          title="Move to board"
          w={{ base: '11', lg: '8' }}
          h={{ base: '11', lg: '8' }}
        >
          <ArrowRight />
        </IconButton>
        <IconButton
          onClick={onDelete}
          variant="ghost"
          size="sm"
          aria-label="Delete item"
          title="Delete item"
          w={{ base: '11', lg: '8' }}
          h={{ base: '11', lg: '8' }}
        >
          <Trash2 />
        </IconButton>
      </Box>
    </HStack>
  );
}
