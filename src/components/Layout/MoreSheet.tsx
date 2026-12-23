import { X } from 'lucide-react';
import { Box, Divider, HStack, VStack } from 'styled-system/jsx';
import { Dialog } from '../ui/dialog';
import { IconButton } from '../ui/icon-button';
import { AccountRow, NavLinks, ToolRows } from './NavRows';
import { MORE_ITEMS } from './navigation';
import { SpaceSwitch } from './SpaceSwitch';
import { TimerRow } from './TimerEntry';

interface MoreSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenCommandBar: () => void;
  onOpenTimer: () => void;
}

export function MoreSheet({ open, onOpenChange, onOpenCommandBar, onOpenTimer }: MoreSheetProps) {
  const close = () => onOpenChange(false);

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(details) => onOpenChange(details.open)}
      lazyMount
      unmountOnExit
    >
      <Dialog.Backdrop />
      <Dialog.Positioner>
        <Dialog.Content w="full" maxW={{ md: 'md' }}>
          <VStack gap="3" alignItems="stretch" p="3">
            <HStack justifyContent="space-between" pl="2">
              <Dialog.Title textStyle="md">More</Dialog.Title>
              <Dialog.CloseTrigger asChild>
                <IconButton variant="ghost" size="lg" aria-label="Close">
                  <X />
                </IconButton>
              </Dialog.CloseTrigger>
            </HStack>
            <SpaceSwitch />
            <Box as="nav" aria-label="More pages">
              <NavLinks items={MORE_ITEMS} onNavigate={close} />
            </Box>
            <Divider color="border.subtle" />
            <ToolRows
              onOpenCommandBar={onOpenCommandBar}
              timer={
                <TimerRow
                  onClick={() => {
                    close();
                    onOpenTimer();
                  }}
                />
              }
              onNavigate={close}
            />
            <Divider color="border.subtle" />
            <AccountRow />
          </VStack>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}
