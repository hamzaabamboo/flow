import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Target } from 'lucide-react';
import { Box, Center, Grid, VStack, HStack } from '../../../styled-system/jsx';
import * as Card from '../../components/ui/styled/card';
import { Button } from '../../components/ui/button';
import { Text } from '../../components/ui/text';
import { Heading } from '../../components/ui/heading';
import { Spinner } from '../../components/ui/spinner';
import { useSpace } from '../../contexts/SpaceContext';
import { useToaster } from '../../contexts/ToasterContext';
import { useDialogs } from '../../utils/useDialogs';
import type { Habit } from '../../shared/types/calendar';
import { api } from '../../api/client';
import { HabitCard } from './HabitCard';
import { HabitDialog } from './HabitDialog';
import {
  EMPTY_HABIT_FORM,
  formatDays,
  habitToFormData,
  type HabitFormData,
  type HabitWithStats
} from './habitForm';

const averageStreak = (habits: Habit[]) =>
  Math.round(
    habits.reduce((sum, habit) => sum + (habit.currentStreak ?? 0), 0) / Math.max(1, habits.length)
  );

export default function HabitsPage() {
  const { currentSpace } = useSpace();
  const { toast } = useToaster();
  const { confirm } = useDialogs();
  const queryClient = useQueryClient();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [formData, setFormData] = useState<HabitFormData>(EMPTY_HABIT_FORM);

  const {
    data: habits = [],
    isLoading,
    isError,
    refetch
  } = useQuery({
    queryKey: ['habits', currentSpace],
    refetchOnMount: 'always',
    queryFn: async () => {
      const { data, error } = await api.api.habits.get({ query: { space: currentSpace } });
      if (error) throw new Error('Failed to fetch habits');
      return (data ?? []) as unknown as HabitWithStats[];
    }
  });

  const closeDialog = () => {
    setIsCreateOpen(false);
    setEditingHabit(null);
    setFormData(EMPTY_HABIT_FORM);
  };

  const refreshHabits = () => queryClient.invalidateQueries({ queryKey: ['habits'] });
  const showError = (error: Error) => toast?.(error.message, { title: 'Error', type: 'error' });

  const saveMutation = useMutation({
    mutationFn: async ({ id, data }: { id?: string; data: HabitFormData }) => {
      const { error } = id
        ? await api.api.habits({ id }).patch(data)
        : await api.api.habits.post({ ...data, space: currentSpace });
      if (error) throw new Error('Could not save the habit. Try again.');
    },
    onSuccess: () => {
      void refreshHabits();
      closeDialog();
    },
    onError: showError
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      const { error } = await api.api.habits({ id }).patch({ active });
      if (error) throw new Error('Could not change the habit. Try again.');
    },
    onSuccess: refreshHabits,
    onError: showError
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api.api.habits({ id }).delete();
      if (error) throw new Error('Could not delete the habit. Try again.');
    },
    onSuccess: refreshHabits,
    onError: showError
  });

  const startEdit = (habit: Habit) => {
    setEditingHabit(habit);
    setFormData(habitToFormData(habit));
  };

  const handleDelete = async (habit: Habit) => {
    const confirmed = await confirm({
      title: 'Delete habit',
      description: `Delete "${habit.name}"? It leaves this page and its reminders stop. To pause it instead, use the power button.`,
      confirmText: 'Delete',
      variant: 'danger'
    });
    if (confirmed) deleteMutation.mutate(habit.id);
  };

  const activeHabits = habits.filter((habit) => habit.active);
  const countByFrequency = (frequency: Habit['frequency']) =>
    activeHabits.filter((habit) => habit.frequency === frequency).length;
  const summary = [
    { label: 'Active Habits', value: activeHabits.length },
    { label: 'Daily Habits', value: countByFrequency('daily') },
    { label: 'Weekly Habits', value: countByFrequency('weekly') },
    { label: 'Avg. Streak', value: formatDays(averageStreak(activeHabits)) }
  ];

  return (
    <Box data-space={currentSpace} p={{ base: '2', md: '4' }}>
      <VStack gap="6" alignItems="stretch">
        <HStack justifyContent="space-between">
          <VStack gap="1" alignItems="start">
            <Heading size="2xl">Habits</Heading>
            <Text color="fg.muted">Build consistent routines and track your progress</Text>
          </VStack>
          <Button onClick={() => setIsCreateOpen(true)} size="lg" colorPalette="blue">
            <Plus width="20" height="20" />
            New Habit
          </Button>
        </HStack>

        {habits.length > 0 && (
          <Grid
            gap="4"
            columns={{ base: 2, md: 4 }}
            borderColor="border.default"
            borderRadius="lg"
            borderWidth="1px"
            p="4"
            bg="bg.subtle"
          >
            {summary.map(({ label, value }) => (
              <VStack key={label} gap="1" alignItems="start">
                <Text color="fg.muted" fontSize="sm">
                  {label}
                </Text>
                <Text fontSize="2xl" fontWeight="bold">
                  {value}
                </Text>
              </VStack>
            ))}
          </Grid>
        )}

        {isLoading ? (
          <Center minH="40vh">
            <Spinner size="lg" label="Loading habits..." />
          </Center>
        ) : isError ? (
          <Center flexDirection="column" gap="3" minH="40vh">
            <Text color="fg.muted">Could not load your habits.</Text>
            <Button variant="outline" onClick={() => void refetch()}>
              Try again
            </Button>
          </Center>
        ) : habits.length === 0 ? (
          <Card.Root>
            <Card.Body py="12" textAlign="center">
              <VStack gap="4">
                <Target style={{ margin: '0 auto', opacity: 0.5 }} width="48" height="48" />
                <VStack gap="2">
                  <Text fontSize="lg" fontWeight="medium">
                    No habits yet
                  </Text>
                  <Text color="fg.muted">
                    Create your first habit to start building consistent routines
                  </Text>
                </VStack>
                <Button onClick={() => setIsCreateOpen(true)} colorPalette="blue">
                  <Plus width="16" height="16" />
                  Create Habit
                </Button>
              </VStack>
            </Card.Body>
          </Card.Root>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))',
              gap: '1rem'
            }}
          >
            {habits.map((habit) => (
              <HabitCard
                key={habit.id}
                habit={habit}
                onToggleActive={() =>
                  toggleActiveMutation.mutate({ id: habit.id, active: !habit.active })
                }
                onEdit={() => startEdit(habit)}
                onDelete={() => void handleDelete(habit)}
              />
            ))}
          </div>
        )}

        <HabitDialog
          open={isCreateOpen || editingHabit !== null}
          isEditing={editingHabit !== null}
          isSaving={saveMutation.isPending}
          formData={formData}
          onChange={setFormData}
          onSubmit={() => saveMutation.mutate({ id: editingHabit?.id, data: formData })}
          onClose={closeDialog}
        />
      </VStack>
    </Box>
  );
}
