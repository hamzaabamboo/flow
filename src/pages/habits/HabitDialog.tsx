import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Box, HStack, VStack } from 'styled-system/jsx';
import { ChoiceButton } from '../../components/Settings/ChoiceButton';
import { Button } from '../../components/ui/button';
import { FormLabel } from '../../components/ui/form-label';
import { IconButton } from '../../components/ui/icon-button';
import { Input } from '../../components/ui/input';
import * as Dialog from '../../components/ui/styled/dialog';
import { Text } from '../../components/ui/text';
import { Textarea } from '../../components/ui/textarea';
import { DAYS_OF_WEEK, type HabitFormData } from './habitForm';

const CONTROL_HEIGHT = { base: '11', md: '10' } as const;

interface HabitDialogProps {
  open: boolean;
  isEditing: boolean;
  isSaving: boolean;
  formData: HabitFormData;
  onChange: (formData: HabitFormData) => void;
  onSubmit: () => void;
  onClose: () => void;
}

function ChoiceField({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <Box>
      <Text id={id} mb="1.5" fontSize="sm" fontWeight="medium">
        {label}
      </Text>
      <HStack role="group" aria-labelledby={id} gap="2" flexWrap="wrap">
        {children}
      </HStack>
    </Box>
  );
}

export function HabitDialog({
  open,
  isEditing,
  isSaving,
  formData,
  onChange,
  onSubmit,
  onClose
}: HabitDialogProps) {
  const toggleDay = (day: number) => {
    const targetDays = formData.targetDays.includes(day)
      ? formData.targetDays.filter((d) => d !== day)
      : [...formData.targetDays, day];
    onChange({ ...formData, targetDays });
  };

  const isIncomplete =
    !formData.name.trim() || (formData.frequency === 'weekly' && formData.targetDays.length === 0);

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(details) => {
        if (!details.open) onClose();
      }}
    >
      <Dialog.Backdrop />
      <Dialog.Positioner>
        <Dialog.Content maxW={{ md: 'lg' }}>
          <VStack gap="4" alignItems="stretch" p={{ base: '4', md: '6' }}>
            <HStack gap="2" justifyContent="space-between" alignItems="start">
              <Box>
                <Dialog.Title>{isEditing ? 'Edit Habit' : 'Create Habit'}</Dialog.Title>
                <Dialog.Description>
                  {isEditing ? 'Update your habit details' : 'Add a new habit to track'}
                </Dialog.Description>
              </Box>
              <Dialog.CloseTrigger asChild>
                <IconButton aria-label="Close" variant="ghost" size="lg" mt="-2" mr="-2">
                  <X width="18" height="18" />
                </IconButton>
              </Dialog.CloseTrigger>
            </HStack>

            <Box>
              <FormLabel htmlFor="habit-name">Name</FormLabel>
              <Input
                id="habit-name"
                h={CONTROL_HEIGHT}
                value={formData.name}
                onChange={(e) => onChange({ ...formData, name: e.target.value })}
                placeholder="e.g., Morning Exercise"
              />
            </Box>

            <Box>
              <FormLabel htmlFor="habit-description">Description (optional)</FormLabel>
              <Textarea
                id="habit-description"
                value={formData.description}
                onChange={(e) => onChange({ ...formData, description: e.target.value })}
                placeholder="Add details about this habit..."
                rows={3}
              />
            </Box>

            <ChoiceField id="habit-frequency" label="Frequency">
              <ChoiceButton
                pressed={formData.frequency === 'daily'}
                onClick={() => onChange({ ...formData, frequency: 'daily', targetDays: [] })}
              >
                Daily
              </ChoiceButton>
              <ChoiceButton
                pressed={formData.frequency === 'weekly'}
                onClick={() => onChange({ ...formData, frequency: 'weekly' })}
              >
                Weekly
              </ChoiceButton>
            </ChoiceField>

            {formData.frequency === 'weekly' && (
              <ChoiceField id="habit-days" label="Target Days">
                {DAYS_OF_WEEK.map(({ value, label }) => (
                  <ChoiceButton
                    key={value}
                    pressed={formData.targetDays.includes(value)}
                    onClick={() => toggleDay(value)}
                  >
                    {label}
                  </ChoiceButton>
                ))}
              </ChoiceField>
            )}

            <Box>
              <FormLabel htmlFor="reminder-time">Reminder Time (optional)</FormLabel>
              <Input
                id="reminder-time"
                type="time"
                h={CONTROL_HEIGHT}
                value={formData.reminderTime}
                onChange={(e) => onChange({ ...formData, reminderTime: e.target.value })}
              />
              <Text mt="1" color="fg.muted" fontSize="xs">
                Get a notification at this time (Japan time) on days the habit is due
              </Text>
            </Box>

            <Box>
              <FormLabel htmlFor="habit-link">Link (optional)</FormLabel>
              <Input
                id="habit-link"
                type="url"
                h={CONTROL_HEIGHT}
                value={formData.link}
                onChange={(e) => onChange({ ...formData, link: e.target.value })}
                placeholder="https://example.com"
              />
              <Text mt="1" color="fg.muted" fontSize="xs">
                Add a related link or resource
              </Text>
            </Box>

            <HStack gap="2" justifyContent="flex-end">
              <Dialog.CloseTrigger asChild>
                <Button variant="outline" h={CONTROL_HEIGHT}>
                  Cancel
                </Button>
              </Dialog.CloseTrigger>
              <Button
                h={CONTROL_HEIGHT}
                onClick={onSubmit}
                loading={isSaving}
                disabled={isIncomplete}
              >
                {isEditing ? 'Update' : 'Create'}
              </Button>
            </HStack>
          </VStack>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}
