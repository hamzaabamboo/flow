import type { FormEvent } from 'react';
import { Box, HStack, VStack } from 'styled-system/jsx';
import type { Column } from '../../shared/types';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import * as Dialog from '../ui/styled/dialog';
import { Text } from '../ui/text';

export interface ColumnValues {
  name: string;
  wipLimit: number | null;
}

interface ColumnDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: ColumnValues) => void;
  column?: Column;
  isSaving?: boolean;
}

export function ColumnDialog({
  open,
  onOpenChange,
  onSubmit,
  column,
  isSaving = false
}: ColumnDialogProps) {
  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    onSubmit({
      name: String(form.get('name')).trim(),
      wipLimit: Number.parseInt(String(form.get('wipLimit')), 10) || null
    });
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(details) => onOpenChange(details.open)}
      lazyMount
      unmountOnExit
    >
      <Dialog.Backdrop />
      <Dialog.Positioner>
        <Dialog.Content maxW={{ base: 'full', md: '400px' }}>
          <form onSubmit={handleSubmit}>
            <VStack gap="4" alignItems="stretch" p="4">
              <VStack gap="1" alignItems="start">
                <Dialog.Title>{column ? 'Edit Column' : 'Add New Column'}</Dialog.Title>
                <Dialog.Description>
                  {column
                    ? 'Update column name and settings'
                    : 'Create a new column for your board'}
                </Dialog.Description>
              </VStack>

              <label>
                <Text mb="1" fontSize="sm" fontWeight="medium">
                  Column Name
                </Text>
                <Input name="name" defaultValue={column?.name} placeholder="Enter column name" />
              </label>

              {column && (
                <Box>
                  <label>
                    <Text mb="1" fontSize="sm" fontWeight="medium">
                      WIP Limit (optional)
                    </Text>
                    <Input
                      type="number"
                      name="wipLimit"
                      defaultValue={column.wipLimit ?? ''}
                      placeholder="Leave empty for no limit"
                      min="0"
                    />
                  </label>
                  <Text mt="1" color="fg.muted" fontSize="xs">
                    Limit the number of tasks in this column
                  </Text>
                </Box>
              )}

              <HStack gap="2" justifyContent="flex-end">
                <Dialog.CloseTrigger asChild>
                  <Button variant="outline">Cancel</Button>
                </Dialog.CloseTrigger>
                <Button type="submit" loading={isSaving}>
                  {column ? 'Save Changes' : 'Create Column'}
                </Button>
              </HStack>
            </VStack>
          </form>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}
