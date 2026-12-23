import { Grid, HStack, VStack } from 'styled-system/jsx';
import type { Habit } from '../../shared/types/calendar';
import { Text } from '../ui/text';
import type { AgendaStats } from './agendaEvents';
import { AgendaSection } from './AgendaSection';
import { HabitLink } from './HabitLink';
import { StatsCard } from './StatsCard';

interface AgendaSidebarProps {
  habits: Habit[] | undefined;
  isLoadingHabits: boolean;
  isErrorHabits: boolean;
  stats: AgendaStats;
}

export function AgendaSidebar({
  habits = [],
  isLoadingHabits,
  isErrorHabits,
  stats
}: AgendaSidebarProps) {
  const uniqueHabits = [...new Map(habits.map((habit) => [habit.id, habit])).values()];
  const message = isLoadingHabits
    ? 'Loading habits...'
    : isErrorHabits
      ? 'Error loading habits'
      : uniqueHabits.length === 0 && 'No habits this week';

  return (
    <Grid
      gap="4"
      gridTemplateColumns={{ base: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) 288px' }}
      alignItems="start"
      w="full"
    >
      <AgendaSection title="This week's habits">
        <VStack gap="0" alignItems="stretch" py="1" px="3.5">
          {message ? (
            <Text py="2" color="fg.muted" fontSize="sm">
              {message}
            </Text>
          ) : (
            uniqueHabits.map((habit) => (
              <HStack key={habit.id} gap="2" justifyContent="space-between" minH="9">
                <Text minW="0" fontSize="sm" fontWeight="medium" overflowWrap="anywhere">
                  {habit.name}
                </Text>
                {habit.link && <HabitLink href={habit.link} name={habit.name} />}
              </HStack>
            ))
          )}
        </VStack>
      </AgendaSection>
      <StatsCard title="Week" stats={stats} />
    </Grid>
  );
}
