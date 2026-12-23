import { Box, VStack, HStack } from '../../../styled-system/jsx';
import { Button } from '../../components/ui/button';
import { Text } from '../../components/ui/text';
import * as Dialog from '../../components/ui/styled/dialog';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import { IconButton } from '../../components/ui/icon-button';
import { DAYS_OF_WEEK, type HabitFormData } from './habitForm';

interface HabitDialogProps {
  open: boolean;
  isEditing: boolean;
  isSaving: boolean;
  formData: HabitFormData;
  onChange: (formData: HabitFormData) => void;
  onSubmit: () => void;
  onClose: () => void;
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

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(details) => {
        if (!details.open) onClose();
      }}
    >
      <Dialog.Backdrop />
      <Dialog.Positioner>
        <Dialog.Content maxW="lg">
          <VStack gap="6" p="6">
            <VStack gap="1">
              <Dialog.Title>{isEditing ? 'Edit Habit' : 'Create Habit'}</Dialog.Title>
              <Dialog.Description>
                {isEditing ? 'Update your habit details' : 'Add a new habit to track'}
              </Dialog.Description>
            </VStack>

            <VStack gap="4" width="100%">
              <Box width="100%">
                <label
                  htmlFor="habit-name"
                  style={{
                    display: 'block',
                    marginBottom: '4px',
                    fontSize: '14px',
                    fontWeight: '500'
                  }}
                >
                  Name
                </label>
                <Input
                  id="habit-name"
                  value={formData.name}
                  onChange={(e) => onChange({ ...formData, name: e.target.value })}
                  placeholder="e.g., Morning Exercise"
                />
              </Box>

              <Box width="100%">
                <label
                  htmlFor="habit-description"
                  style={{
                    display: 'block',
                    marginBottom: '4px',
                    fontSize: '14px',
                    fontWeight: '500'
                  }}
                >
                  Description (optional)
                </label>
                <Textarea
                  id="habit-description"
                  value={formData.description}
                  onChange={(e) => onChange({ ...formData, description: e.target.value })}
                  placeholder="Add details about this habit..."
                  rows={3}
                />
              </Box>

              <Box width="100%">
                <label
                  htmlFor="frequency-selector"
                  style={{
                    display: 'block',
                    marginBottom: '4px',
                    fontSize: '14px',
                    fontWeight: '500'
                  }}
                >
                  Frequency
                </label>
                <HStack gap="2">
                  <Button
                    variant={formData.frequency === 'daily' ? 'solid' : 'outline'}
                    onClick={() => onChange({ ...formData, frequency: 'daily', targetDays: [] })}
                    flex="1"
                  >
                    Daily
                  </Button>
                  <Button
                    variant={formData.frequency === 'weekly' ? 'solid' : 'outline'}
                    onClick={() => onChange({ ...formData, frequency: 'weekly' })}
                    flex="1"
                  >
                    Weekly
                  </Button>
                </HStack>
              </Box>

              {formData.frequency === 'weekly' && (
                <Box width="100%">
                  <label
                    htmlFor="target-days"
                    style={{
                      display: 'block',
                      marginBottom: '8px',
                      fontSize: '14px',
                      fontWeight: '500'
                    }}
                  >
                    Target Days
                  </label>
                  <HStack gap="2" flexWrap="wrap">
                    {DAYS_OF_WEEK.map((day) => (
                      <Button
                        key={day.value}
                        size="sm"
                        variant={formData.targetDays.includes(day.value) ? 'solid' : 'outline'}
                        onClick={() => toggleDay(day.value)}
                      >
                        {day.label}
                      </Button>
                    ))}
                  </HStack>
                </Box>
              )}

              <Box width="100%">
                <label
                  htmlFor="reminder-time"
                  style={{
                    display: 'block',
                    marginBottom: '4px',
                    fontSize: '14px',
                    fontWeight: '500'
                  }}
                >
                  Reminder Time (optional)
                </label>
                <Input
                  id="reminder-time"
                  type="time"
                  value={formData.reminderTime}
                  onChange={(e) => onChange({ ...formData, reminderTime: e.target.value })}
                  placeholder="Select time"
                />
                <Text mt="1" color="fg.muted" fontSize="xs">
                  Get a notification at this time (Japan time) on days the habit is due
                </Text>
              </Box>

              <Box width="100%">
                <label
                  htmlFor="habit-link"
                  style={{
                    display: 'block',
                    marginBottom: '4px',
                    fontSize: '14px',
                    fontWeight: '500'
                  }}
                >
                  Link (optional)
                </label>
                <Input
                  id="habit-link"
                  type="url"
                  value={formData.link}
                  onChange={(e) => onChange({ ...formData, link: e.target.value })}
                  placeholder="https://example.com"
                />
                <Text mt="1" color="fg.muted" fontSize="xs">
                  Add a related link or resource
                </Text>
              </Box>
            </VStack>

            <HStack gap="2" justifyContent="flex-end" width="100%">
              <Dialog.CloseTrigger asChild>
                <Button variant="outline">Cancel</Button>
              </Dialog.CloseTrigger>
              <Button
                onClick={onSubmit}
                loading={isSaving}
                disabled={
                  !formData.name.trim() ||
                  (formData.frequency === 'weekly' && formData.targetDays.length === 0)
                }
                colorPalette="blue"
              >
                {isEditing ? 'Update' : 'Create'}
              </Button>
            </HStack>
          </VStack>
          <Dialog.CloseTrigger asChild position="absolute" top="2" right="2">
            <IconButton aria-label="Close" variant="ghost" size="sm">
              <span>×</span>
            </IconButton>
          </Dialog.CloseTrigger>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}
