import { Clock, ExternalLink, Pencil, Power, Trash2 } from 'lucide-react';
import { css } from 'styled-system/css';
import { Box, Flex, HStack } from 'styled-system/jsx';
import { Badge } from '../../components/ui/badge';
import { IconButton } from '../../components/ui/icon-button';
import { Text } from '../../components/ui/text';
import { DAYS_OF_WEEK, formatDays, type HabitWithStats } from './habitForm';

const TAP_SIZE = { base: '11', lg: '9' } as const;

const link = css({
  display: 'inline-flex',
  gap: '1',
  alignItems: 'center',
  minH: { base: '11', lg: '6' },
  color: 'colorPalette.text',
  _hover: { textDecoration: 'underline' }
});

interface HabitRowProps {
  habit: HabitWithStats;
  onToggleActive: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function HabitRow({ habit, onToggleActive, onEdit, onDelete }: HabitRowProps) {
  const days = habit.frequency === 'weekly' ? (habit.targetDays ?? []).toSorted() : [];
  const stats = [
    { label: 'Streak', value: formatDays(habit.currentStreak ?? 0) },
    { label: 'Total', value: `${habit.totalCompletions ?? 0} times` },
    { label: 'Rate', value: `${habit.completionRate ?? 0}%` }
  ];

  return (
    <Flex
      as="li"
      columnGap="4"
      rowGap="2"
      flexWrap="wrap"
      alignItems="center"
      borderColor="border.subtle"
      borderTopWidth="1px"
      py="2.5"
      px="3.5"
      _first={{ borderTopWidth: '0' }}
    >
      <Box flex="1" order="1" minW="0">
        <Text
          data-paused={!habit.active}
          fontSize={{ base: 'md', lg: 'sm' }}
          fontWeight="medium"
          overflowWrap="anywhere"
          css={{ '&[data-paused=true]': { color: 'fg.muted' } }}
        >
          {habit.name}
        </Text>
        {habit.description && (
          <Text color="fg.muted" fontSize="sm" overflowWrap="anywhere">
            {habit.description}
          </Text>
        )}
      </Box>

      <HStack gap="0" order={{ base: '2', lg: '4' }}>
        <IconButton
          variant="ghost"
          size="sm"
          w={TAP_SIZE}
          h={TAP_SIZE}
          onClick={onToggleActive}
          aria-label={`${habit.active ? 'Disable' : 'Enable'} habit ${habit.name}`}
        >
          <Power width="16" height="16" />
        </IconButton>
        <IconButton
          variant="ghost"
          size="sm"
          w={TAP_SIZE}
          h={TAP_SIZE}
          onClick={onEdit}
          aria-label={`Edit habit ${habit.name}`}
        >
          <Pencil width="16" height="16" />
        </IconButton>
        <IconButton
          variant="ghost"
          size="sm"
          w={TAP_SIZE}
          h={TAP_SIZE}
          onClick={onDelete}
          aria-label={`Delete habit ${habit.name}`}
          colorPalette="red"
        >
          <Trash2 width="16" height="16" />
        </IconButton>
      </HStack>

      <Flex
        order="3"
        columnGap="5"
        rowGap="1"
        flexWrap="wrap"
        justifyContent="space-between"
        alignItems="center"
        w={{ base: 'full', lg: 'auto' }}
      >
        <HStack gap="1.5" flexWrap="wrap" color="fg.muted" fontSize="xs">
          {!habit.active && (
            <Badge size="sm" variant="outline">
              Paused
            </Badge>
          )}
          <Badge size="sm" variant="subtle">
            {habit.frequency === 'daily' ? 'Daily' : 'Weekly'}
          </Badge>
          {days.map((day) => (
            <Badge key={day} size="sm" variant="outline">
              {DAYS_OF_WEEK[day].label}
            </Badge>
          ))}
          {habit.reminderTime && (
            <HStack gap="1" fontVariantNumeric="tabular-nums">
              <Clock width="14" height="14" aria-hidden />
              Reminder at {habit.reminderTime}
            </HStack>
          )}
          {habit.link && (
            <a className={link} href={habit.link} target="_blank" rel="noopener noreferrer">
              <ExternalLink width="14" height="14" aria-hidden />
              Open Link
            </a>
          )}
        </HStack>

        <HStack gap="4" w={{ base: 'full', lg: 'auto' }}>
          {stats.map(({ label, value }) => (
            <Box key={label} minW="14">
              <Text color="fg.muted" fontSize="xs">
                {label}
              </Text>
              <Text fontSize="sm" fontWeight="medium" fontVariantNumeric="tabular-nums">
                {value}
              </Text>
            </Box>
          ))}
        </HStack>
      </Flex>
    </Flex>
  );
}
