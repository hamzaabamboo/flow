import { css } from 'styled-system/css';
import { Box, Grid, HStack, VStack } from 'styled-system/jsx';
import { Button } from '../../components/ui/button';
import { Dialog } from '../../components/ui/dialog';
import { Text } from '../../components/ui/text';
import type { BoardWithColumns } from '../../shared/types/board';

const columnButton = css({
  borderColor: 'border.default',
  borderRadius: 'l2',
  borderWidth: '1px',
  minW: '0',
  minH: { base: '11', md: '9' },
  px: '2.5',
  fontSize: 'sm',
  fontWeight: 'medium',
  textAlign: 'left',
  overflowWrap: 'anywhere',
  cursor: 'pointer',
  _hover: { bg: 'bg.subtle' },
  '&[aria-pressed=true]': {
    borderColor: 'colorPalette.default',
    color: 'colorPalette.text',
    bg: 'colorPalette.a3'
  }
});

interface MoveDialogProps {
  open: boolean;
  count: number;
  boards: BoardWithColumns[];
  columnId: string;
  isMoving: boolean;
  onColumnChange: (columnId: string) => void;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

export function MoveDialog({
  open,
  count,
  boards,
  columnId,
  isMoving,
  onColumnChange,
  onOpenChange,
  onConfirm
}: MoveDialogProps) {
  const noun = count === 1 ? 'item' : 'items';

  return (
    <Dialog.Root open={open} onOpenChange={(details) => onOpenChange(details.open)}>
      <Dialog.Backdrop />
      <Dialog.Positioner>
        <Dialog.Content w={{ base: 'full', md: '560px' }}>
          <VStack gap="4" alignItems="stretch" p={{ base: '4', md: '6' }}>
            <VStack gap="1" alignItems="stretch">
              <Dialog.Title>Move to board</Dialog.Title>
              <Dialog.Description>
                Select where to add {count} {noun}
              </Dialog.Description>
            </VStack>

            {boards.map((board) => (
              <Box key={board.id} role="group" aria-label={board.name}>
                <Text mb="1.5" color="fg.muted" fontSize="xs" fontWeight="medium">
                  {board.name}
                </Text>
                <Grid gap="2" columns={{ base: 2, md: 3 }}>
                  {board.columns.map((column) => (
                    <button
                      key={column.id}
                      type="button"
                      className={columnButton}
                      aria-pressed={columnId === column.id}
                      onClick={() => onColumnChange(column.id)}
                    >
                      {column.name}
                    </button>
                  ))}
                </Grid>
              </Box>
            ))}

            <HStack
              position="sticky"
              bottom="0"
              gap="2"
              justifyContent="flex-end"
              py="2"
              bg="bg.default"
            >
              <Dialog.CloseTrigger asChild>
                <Button variant="outline" size="sm" h={{ base: '11', md: '9' }}>
                  Cancel
                </Button>
              </Dialog.CloseTrigger>
              <Button
                size="sm"
                onClick={onConfirm}
                loading={isMoving}
                h={{ base: '11', md: '9' }}
                flex={{ base: '1', md: 'none' }}
              >
                Move {noun}
              </Button>
            </HStack>
          </VStack>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}
