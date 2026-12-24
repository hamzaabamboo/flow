import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { VStack } from 'styled-system/jsx';
import { PageSection } from '../../components/Settings/PageSection';
import { PageLoadError, PageLoading } from '../../components/Settings/PageStatus';
import { StatGrid } from '../../components/Settings/StatGrid';
import { Button } from '../../components/ui/button';
import { PageHeader } from '../../components/ui/page-header';
import { Text } from '../../components/ui/text';
import { useSpace } from '../../contexts/SpaceContext';
import { useToaster } from '../../contexts/ToasterContext';
import { useDialogs } from '../../utils/useDialogs';
import type { Habit } from '../../shared/types/calendar';
import { api } from '../../api/client';
import { HabitDialog } from './HabitDialog';
import { HabitRow } from './HabitRow';
import {
  EMPTY_HABIT_FORM,
  formatDays,
  habitToFormData,
  type HabitFormData,
  type HabitWithStats
} from './habitForm';

const TAP_HEIGHT = { base: '11', lg: '9' } as const;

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
    isLoadingError,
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

  const renderHabits = () => {
    if (isLoading) return <PageLoading label="Loading habits..." />;
    if (isLoadingError) {
      return <PageLoadError message="Could not load your habits." onRetry={() => void refetch()} />;
    }
    if (habits.length === 0) {
      return (
        <PageSection title="Your habits">
          <VStack gap="3" py="8" px="3.5" textAlign="center">
            <Text fontSize="sm" fontWeight="medium">
              No habits yet
            </Text>
            <Text color="fg.muted" fontSize="sm">
              Create your first habit to start building consistent routines
            </Text>
            <Button
              variant="outline"
              size="sm"
              h={TAP_HEIGHT}
              onClick={() => setIsCreateOpen(true)}
            >
              <Plus width="16" height="16" />
              Create Habit
            </Button>
          </VStack>
        </PageSection>
      );
    }
    return (
      <>
        <PageSection title="Summary">
          <StatGrid stats={summary} />
        </PageSection>
        <PageSection title="Your habits">
          <ul>
            {habits.map((habit) => (
              <HabitRow
                key={habit.id}
                habit={habit}
                onToggleActive={() =>
                  toggleActiveMutation.mutate({ id: habit.id, active: !habit.active })
                }
                onEdit={() => startEdit(habit)}
                onDelete={() => void handleDelete(habit)}
              />
            ))}
          </ul>
        </PageSection>
      </>
    );
  };

  return (
    <VStack gap="4" alignItems="stretch" w="full" maxW="1180px">
      <PageHeader
        title="Habits"
        description="Build consistent routines and track your progress"
        actions={
          <Button variant="outline" size="sm" h={TAP_HEIGHT} onClick={() => setIsCreateOpen(true)}>
            <Plus width="16" height="16" />
            New Habit
          </Button>
        }
      />

      {renderHabits()}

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
  );
}
