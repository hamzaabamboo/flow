import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Portal } from '@ark-ui/react/portal';
import { HStack, VStack } from 'styled-system/jsx';
import { Dialog } from '../ui/dialog';
import { IconButton } from '../ui/icon-button';
import { TimerPanel, TimerProvider } from '.';
import { onOpenTimer } from './openTimer';

export function PomodoroTimer() {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => onOpenTimer(() => setIsOpen(true)), []);

  return (
    <TimerProvider>
      <Dialog.Root
        open={isOpen}
        onOpenChange={({ open }) => setIsOpen(open)}
        lazyMount
        unmountOnExit
      >
        <Portal>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content>
              <VStack gap="4" alignItems="stretch" p="4">
                <HStack justifyContent="space-between">
                  <Dialog.Title>Timer</Dialog.Title>
                  <Dialog.CloseTrigger asChild>
                    <IconButton variant="ghost" size="lg" aria-label="Close">
                      <X width="18" height="18" />
                    </IconButton>
                  </Dialog.CloseTrigger>
                </HStack>
                <TimerPanel />
              </VStack>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    </TimerProvider>
  );
}
