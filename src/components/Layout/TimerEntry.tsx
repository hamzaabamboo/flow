import type { ComponentProps } from 'react';
import { Portal } from '@ark-ui/react/portal';
import { Timer, X } from 'lucide-react';
import { HStack, VStack } from 'styled-system/jsx';
import { TimerPanel, useTimer } from '../Pomodoro';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { IconButton } from '../ui/icon-button';
import { Popover } from '../ui/popover';
import { navRow, RowNote } from './NavRow';

export function TimerRow(props: ComponentProps<'button'>) {
  const { display } = useTimer();

  return (
    <button type="button" {...props} className={navRow}>
      <Timer aria-hidden />
      Timer
      <RowNote>{display}</RowNote>
    </button>
  );
}

export function TimerPopover() {
  return (
    <Popover.Root
      lazyMount
      unmountOnExit
      positioning={{ placement: 'right-end', strategy: 'fixed', gutter: 12 }}
    >
      <Popover.Trigger asChild>
        <TimerRow />
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner>
          <Popover.Content w="280px">
            <Popover.Title mb="3">Focus timer</Popover.Title>
            <TimerPanel />
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}

export function RunningTimerButton({ onClick }: { onClick: () => void }) {
  const { display, isRunning } = useTimer();
  if (!isRunning) return null;

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={onClick}
      aria-label={`Timer, ${display} left`}
      display={{ base: 'inline-flex', lg: 'none' }}
      h="11"
      px="2"
      fontVariantNumeric="tabular-nums"
    >
      <Timer />
      {display}
    </Button>
  );
}

interface TimerSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finalFocusEl?: () => HTMLElement | null;
}

export function TimerSheet({ open, onOpenChange, finalFocusEl }: TimerSheetProps) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(details) => onOpenChange(details.open)}
      finalFocusEl={finalFocusEl}
      lazyMount
      unmountOnExit
    >
      <Dialog.Backdrop />
      <Dialog.Positioner>
        <Dialog.Content w={{ base: 'full', md: '360px' }}>
          <VStack gap="3" alignItems="stretch" p="4">
            <HStack justifyContent="space-between">
              <Dialog.Title textStyle="md">Focus timer</Dialog.Title>
              <Dialog.CloseTrigger asChild>
                <IconButton variant="ghost" size="lg" aria-label="Close">
                  <X />
                </IconButton>
              </Dialog.CloseTrigger>
            </HStack>
            <TimerPanel />
          </VStack>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}
