import { useState } from 'react';
import { format } from 'date-fns';
import { ArrowRight } from 'lucide-react';
import { Portal } from '@ark-ui/react/portal';
import { VStack, HStack, Box } from 'styled-system/jsx';
import { Button } from '../ui/button';
import { Text } from '../ui/text';
import { Select, createListCollection } from '../ui/select';
import { SimpleDatePicker } from '../ui/simple-date-picker';
import * as Dialog from '../ui/styled/dialog';
import { shiftDateKey, toJstDateKey } from '../../shared/utils/timezone';
import { toLocalDate } from './agendaEvents';

type CarryOverTarget = 'today' | 'tomorrow' | 'next_week' | 'end_of_month' | 'custom';

interface CarryOverControlsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCarryOver: (dateKey: string) => void;
  isCarryingOver?: boolean;
  title: string;
  description?: string;
  buttonText?: string;
}

const carryOverOptions = createListCollection({
  items: [
    { label: 'Today', value: 'today' },
    { label: 'Tomorrow', value: 'tomorrow' },
    { label: 'Next Week', value: 'next_week' },
    { label: 'End of Month', value: 'end_of_month' },
    { label: 'Custom Date', value: 'custom' }
  ]
});

const targetDateKey = (target: CarryOverTarget, customDate: string) => {
  const today = toJstDateKey(new Date());
  const [year, month] = today.split('-').map(Number);

  switch (target) {
    case 'today':
      return today;
    case 'tomorrow':
      return shiftDateKey(today, 1);
    case 'next_week':
      return shiftDateKey(today, 7);
    case 'end_of_month':
      return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
    case 'custom':
      return customDate;
  }
};

export function CarryOverControls({
  open,
  onOpenChange,
  onCarryOver,
  isCarryingOver,
  title,
  description = 'Choose the new day. A task keeps its time of day while that is still ahead.',
  buttonText = 'Carry over'
}: CarryOverControlsProps) {
  const [target, setTarget] = useState<CarryOverTarget>('today');
  const [customDate, setCustomDate] = useState(() => toJstDateKey(new Date()));
  const dateKey = targetDateKey(target, customDate);

  const handleCarryOver = () => {
    onCarryOver(dateKey);
    onOpenChange(false);
  };

  return (
    <Dialog.Root
      lazyMount
      unmountOnExit
      open={open}
      onOpenChange={(details) => onOpenChange(details.open)}
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content maxW="md">
            <VStack gap="6" alignItems="stretch" p="6">
              {/* Header */}
              <VStack gap="1" alignItems="stretch">
                <Dialog.Title>{title}</Dialog.Title>
                <Dialog.Description>{description}</Dialog.Description>
              </VStack>

              {/* Body */}
              <VStack gap="4" alignItems="stretch">
                <Box>
                  <Text mb="2" fontSize="sm" fontWeight="medium">
                    Target Date
                  </Text>
                  <Select.Root
                    collection={carryOverOptions}
                    value={[target]}
                    onValueChange={(details) => setTarget(details.value[0] as CarryOverTarget)}
                    size="md"
                  >
                    <Select.Trigger>
                      <Select.ValueText placeholder="Select target date" />
                    </Select.Trigger>
                    <Select.Positioner>
                      <Select.Content>
                        {carryOverOptions.items.map((item) => (
                          <Select.Item key={item.value} item={item}>
                            <Select.ItemText>{item.label}</Select.ItemText>
                          </Select.Item>
                        ))}
                      </Select.Content>
                    </Select.Positioner>
                  </Select.Root>
                </Box>

                {target === 'custom' && (
                  <Box>
                    <Text mb="2" fontSize="sm" fontWeight="medium">
                      Custom Date
                    </Text>
                    <SimpleDatePicker
                      value={customDate}
                      onChange={(value) => value && setCustomDate(value)}
                      size="md"
                    />
                  </Box>
                )}

                <Text color="fg.muted" fontSize="sm">
                  New day:{' '}
                  <Text as="span" color="fg.default" fontWeight="medium">
                    {format(toLocalDate(dateKey), 'EEE, MMM d, yyyy')}
                  </Text>
                </Text>
              </VStack>

              {/* Footer */}
              <HStack gap="3" justify="flex-end">
                <Dialog.CloseTrigger asChild>
                  <Button variant="outline">Cancel</Button>
                </Dialog.CloseTrigger>
                <Button variant="solid" onClick={handleCarryOver} disabled={isCarryingOver}>
                  <ArrowRight width="16" height="16" />
                  {buttonText}
                </Button>
              </HStack>
            </VStack>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
