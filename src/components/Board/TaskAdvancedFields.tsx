import { useState } from 'react';
import { X, Plus, Tag, RefreshCw, Calendar, CheckSquare } from 'lucide-react';
import type { SimpleSubtask } from '../../shared/types';
import { Input } from '../ui/input';
import { Select, createListCollection } from '../ui/select';
import { IconButton } from '../ui/icon-button';
import { Text } from '../ui/text';
import { Checkbox } from '../ui/checkbox';
import { SimpleDatePicker } from '../ui/simple-date-picker';
import { Box, VStack, HStack } from 'styled-system/jsx';

const recurringOptions = createListCollection({
  items: [
    { label: 'None', value: '' },
    { label: 'Daily', value: 'daily' },
    { label: 'Weekly', value: 'weekly' },
    { label: 'Bi-weekly', value: 'biweekly' },
    { label: 'Monthly', value: 'monthly' },
    { label: 'End of Month', value: 'end_of_month' },
    { label: 'Yearly', value: 'yearly' }
  ]
});

interface TaskAdvancedFieldsProps {
  recurringPattern: string;
  onRecurringPatternChange: (pattern: string) => void;
  recurringEndDate: string;
  onRecurringEndDateChange: (date: string) => void;
  labels: string[];
  onLabelsChange: (labels: string[]) => void;
  subtasks?: SimpleSubtask[];
  onSubtasksChange: (subtasks: SimpleSubtask[]) => void;
}

export function TaskAdvancedFields({
  recurringPattern,
  onRecurringPatternChange,
  recurringEndDate,
  onRecurringEndDateChange,
  labels,
  onLabelsChange,
  subtasks,
  onSubtasksChange
}: TaskAdvancedFieldsProps) {
  const [newLabel, setNewLabel] = useState('');
  const [newSubtask, setNewSubtask] = useState('');

  const addLabel = () => {
    const label = newLabel.trim();
    if (label && !labels.includes(label)) onLabelsChange([...labels, label]);
    setNewLabel('');
  };

  const addSubtask = () => {
    const title = newSubtask.trim();
    if (!title) return;
    onSubtasksChange([...(subtasks ?? []), { id: crypto.randomUUID(), title, completed: false }]);
    setNewSubtask('');
  };

  return (
    <VStack gap="4" borderColor="border.default" borderTopWidth="1px" w="full" pt="4">
      <Box w="full">
        <Text mb="1" fontSize="sm" fontWeight="medium">
          <RefreshCw size={14} style={{ display: 'inline', marginRight: '4px' }} />
          Recurring
        </Text>
        <Select.Root
          collection={recurringOptions}
          value={[recurringPattern]}
          onValueChange={(details) => onRecurringPatternChange(details.value[0] || '')}
        >
          <Select.Control>
            <Select.Trigger w="full">
              <Select.ValueText placeholder="No recurrence" />
            </Select.Trigger>
          </Select.Control>
          <Select.Positioner>
            <Select.Content>
              {recurringOptions.items.map((item) => (
                <Select.Item key={item.value} item={item}>
                  <Select.ItemText>{item.label}</Select.ItemText>
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Positioner>
        </Select.Root>
      </Box>

      {recurringPattern && (
        <Box w="full">
          <Text mb="1" fontSize="sm" fontWeight="medium">
            <Calendar size={14} style={{ display: 'inline', marginRight: '4px' }} />
            End Date (optional)
          </Text>
          <SimpleDatePicker
            value={recurringEndDate}
            onChange={onRecurringEndDateChange}
            placeholder="Leave empty for indefinite"
          />
          <Text mt="1" color="fg.muted" fontSize="xs">
            Leave empty to repeat indefinitely
          </Text>
        </Box>
      )}

      <Box w="full">
        <Text mb="1" fontSize="sm" fontWeight="medium">
          <Tag size={14} style={{ display: 'inline', marginRight: '4px' }} />
          Labels
        </Text>
        <HStack gap="2" flexWrap="wrap">
          {labels.map((label) => (
            <HStack
              key={label}
              gap="1"
              borderRadius="md"
              py="1"
              px="2"
              fontSize="sm"
              bg="colorPalette.subtle"
            >
              <Text>{label}</Text>
              <IconButton
                size="xs"
                variant="ghost"
                aria-label={`Remove label ${label}`}
                onClick={() => onLabelsChange(labels.filter((item) => item !== label))}
                type="button"
              >
                <X size={12} />
              </IconButton>
            </HStack>
          ))}
          <Input
            placeholder="Add label..."
            size="sm"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                addLabel();
              }
            }}
            maxW="150px"
          />
        </HStack>
      </Box>

      {subtasks && (
        <Box w="full">
          <Text mb="1" fontSize="sm" fontWeight="medium">
            <CheckSquare size={14} style={{ display: 'inline', marginRight: '4px' }} />
            Subtasks
          </Text>
          <VStack gap="2" alignItems="start">
            {subtasks.map((subtask, index) => (
              <HStack key={subtask.id || subtask.title} gap="2" w="full">
                <Checkbox
                  size="sm"
                  aria-label={subtask.title}
                  checked={subtask.completed}
                  onCheckedChange={() =>
                    onSubtasksChange(
                      subtasks.map((item, i) =>
                        i === index ? { ...item, completed: !item.completed } : item
                      )
                    )
                  }
                />
                <Text
                  flex="1"
                  color={subtask.completed ? 'fg.muted' : 'fg.default'}
                  textDecoration={subtask.completed ? 'line-through' : 'none'}
                  fontSize="sm"
                >
                  {subtask.title}
                </Text>
                <IconButton
                  size="xs"
                  variant="ghost"
                  aria-label="Remove subtask"
                  onClick={() => onSubtasksChange(subtasks.filter((_, i) => i !== index))}
                  type="button"
                >
                  <X size={14} />
                </IconButton>
              </HStack>
            ))}
            <HStack gap="2" w="full">
              <Input
                size="sm"
                placeholder="Add subtask..."
                value={newSubtask}
                onChange={(e) => setNewSubtask(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    addSubtask();
                  }
                }}
              />
              <IconButton
                size="sm"
                aria-label="Add subtask"
                onClick={addSubtask}
                variant="outline"
                type="button"
              >
                <Plus size={14} />
              </IconButton>
            </HStack>
          </VStack>
        </Box>
      )}
    </VStack>
  );
}
