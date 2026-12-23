import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Portal } from '@ark-ui/react/portal';
import { Box, HStack, VStack } from 'styled-system/jsx';
import { Button } from '../ui/button';
import { IconButton } from '../ui/icon-button';
import * as Dialog from '../ui/styled/dialog';

interface SettingsDialogProps {
  open: boolean;
  title: string;
  description: string;
  submitLabel: string;
  isSaving: boolean;
  canSubmit: boolean;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}

export function SettingsDialog({
  open,
  title,
  description,
  submitLabel,
  isSaving,
  canSubmit,
  onSubmit,
  onClose,
  children
}: SettingsDialogProps) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(details) => {
        if (!details.open) onClose();
      }}
      lazyMount
      unmountOnExit
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content maxW={{ md: 'md' }}>
            <VStack gap="4" alignItems="stretch" p={{ base: '4', md: '6' }}>
              <HStack gap="2" justifyContent="space-between" alignItems="start">
                <Box>
                  <Dialog.Title>{title}</Dialog.Title>
                  <Dialog.Description>{description}</Dialog.Description>
                </Box>
                <Dialog.CloseTrigger asChild>
                  <IconButton variant="ghost" size="lg" mt="-2" mr="-2" aria-label="Close">
                    <X width="18" height="18" />
                  </IconButton>
                </Dialog.CloseTrigger>
              </HStack>
              {children}
              <HStack gap="2" justifyContent="flex-end">
                <Dialog.CloseTrigger asChild>
                  <Button variant="outline" h={{ base: '11', md: '10' }}>
                    Cancel
                  </Button>
                </Dialog.CloseTrigger>
                <Button
                  h={{ base: '11', md: '10' }}
                  onClick={onSubmit}
                  loading={isSaving}
                  disabled={!canSubmit}
                >
                  {submitLabel}
                </Button>
              </HStack>
            </VStack>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
