import { Flex, HStack } from 'styled-system/jsx';
import type { Habit } from '../../shared/types/calendar';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/checkbox';
import { Skeleton } from '../ui/skeleton';
import { Text } from '../ui/text';
import { AgendaSection } from './AgendaSection';
import { HabitLink } from './HabitLink';

interface HabitsCardProps {
  habits: Habit[] | undefined;
  isLoading: boolean;
  isError: boolean;
  onToggleHabit: (habit: Habit) => void;
  onCompleteAll: () => void;
}

export function HabitsCard({
  habits = [],
  isLoading,
  isError,
  onToggleHabit,
  onCompleteAll
}: HabitsCardProps) {
  const doneCount = habits.filter((habit) => habit.completedToday).length;
  const isReady = !isLoading && !isError;

  return (
    <AgendaSection
      title="Habits"
      meta={isReady && habits.length > 0 && `${doneCount} of ${habits.length}`}
      actions={
        isReady &&
        doneCount < habits.length && (
          <Button variant="ghost" size="xs" h={{ base: '11', md: '8' }} onClick={onCompleteAll}>
            Complete all
          </Button>
        )
      }
    >
      <Flex
        gap={{ base: '2', lg: '0' }}
        flexDirection={{ base: 'row', lg: 'column' }}
        flexWrap={{ base: 'wrap', lg: 'nowrap' }}
        p={{ base: '3', lg: '0' }}
      >
        {isLoading && <Skeleton w="full" h="11" aria-label="Loading habits" />}
        {isError && (
          <Text p={{ lg: '3.5' }} color="fg.muted" fontSize="sm">
            Error loading habits
          </Text>
        )}
        {isReady && habits.length === 0 && (
          <Text p={{ lg: '3.5' }} color="fg.muted" fontSize="sm">
            No habits yet
          </Text>
        )}
        {isReady &&
          habits.map((habit) => (
            <HStack
              key={habit.id}
              gap="2"
              borderColor={{ base: 'border.default', lg: 'border.subtle' }}
              borderWidth={{ base: '1px', lg: '0' }}
              borderBottomWidth="1px"
              borderRadius={{ base: 'l3', lg: '0' }}
              maxW="full"
              px={{ base: '3', lg: '3.5' }}
              _last={{ borderBottomWidth: { lg: '0' } }}
            >
              <Checkbox
                size="sm"
                checked={habit.completedToday}
                onCheckedChange={() => onToggleHabit(habit)}
                flex="1"
                minW="0"
                minH={{ base: '11', lg: '10' }}
                cursor="pointer"
              >
                <Text
                  as="span"
                  color={habit.completedToday ? 'fg.muted' : 'fg.default'}
                  textDecoration={habit.completedToday ? 'line-through' : 'none'}
                  fontSize="sm"
                  fontWeight="medium"
                  overflowWrap="anywhere"
                >
                  {habit.name}
                </Text>
              </Checkbox>
              {(habit.currentStreak ?? 0) > 0 && (
                <Text color="fg.muted" fontSize="xs" fontVariantNumeric="tabular-nums">
                  🔥{habit.currentStreak}
                </Text>
              )}
              {habit.link && <HabitLink href={habit.link} name={habit.name} />}
            </HStack>
          ))}
      </Flex>
    </AgendaSection>
  );
}
