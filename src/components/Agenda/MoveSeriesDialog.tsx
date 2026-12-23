import { format } from 'date-fns';
import { Portal } from '@ark-ui/react/portal';
import { VStack } from 'styled-system/jsx';
import { Button } from '../ui/button';
import * as Dialog from '../ui/styled/dialog';
import { toLocalDate } from './agendaEvents';

interface MoveSeriesDialogProps {
  open: boolean;
  title: string;
  instanceDate: string;
  onOneDate: () => void;
  onLaterDates: () => void;
  onCancel: () => void;
}

export function MoveSeriesDialog({
  open,
  title,
  instanceDate,
  onOneDate,
  onLaterDates,
  onCancel
}: MoveSeriesDialogProps) {
  const date = instanceDate && format(toLocalDate(instanceDate), 'EEE, MMM d');

  return (
    <Dialog.Root
      lazyMount
      unmountOnExit
      open={open}
      onOpenChange={(details) => !details.open && onCancel()}
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content maxW="sm">
            <VStack gap="6" alignItems="stretch" p="6">
              <VStack gap="1" alignItems="start">
                <Dialog.Title>Move a repeating task</Dialog.Title>
                <Dialog.Description>
                  "{title}" repeats. Choose which dates the new due date applies to.
                </Dialog.Description>
              </VStack>
              <VStack gap="2" alignItems="stretch">
                <Button variant="solid" onClick={onOneDate}>
                  Only {date}
                </Button>
                <Button variant="outline" onClick={onLaterDates}>
                  {date} and all later dates
                </Button>
                <Button variant="ghost" onClick={onCancel}>
                  Cancel
                </Button>
              </VStack>
            </VStack>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
