import { Portal } from '@ark-ui/react/portal';
import { HStack, VStack, Box } from 'styled-system/jsx';
import type { BoardWithColumns } from '../../shared/types';
import { pickCaptureColumn, sortColumns } from '../../shared/utils/captureColumn';
import { Select, createListCollection } from '../ui/select';
import { Text } from '../ui/text';

export interface Destination {
  boardId: string;
  columnId: string;
}

export const NO_DESTINATION: Destination = { boardId: '', columnId: '' };

interface DestinationPickerProps {
  boards: BoardWithColumns[];
  value: Destination;
  onChange: (destination: Destination) => void;
}

interface PickerProps {
  label: string;
  options: Array<{ id: string; name: string }>;
  placeholder: string;
  value: string;
  onChange: (id: string) => void;
}

function Picker({ label, options, placeholder, value, onChange }: PickerProps) {
  const items = options.map(({ id, name }) => ({ label: name, value: id }));

  return (
    <Box flex="1" minW={{ base: 'full', md: '0' }}>
      <Select.Root
        lazyMount
        unmountOnExit
        collection={createListCollection({ items })}
        value={value ? [value] : []}
        onValueChange={(details) => onChange(details.value[0])}
        size="sm"
      >
        <Select.Label srOnly>{label}</Select.Label>
        <Select.Trigger>
          <Select.ValueText placeholder={placeholder} />
        </Select.Trigger>
        <Portal>
          <Select.Positioner>
            <Select.Content maxW="300px">
              {items.map((item) => (
                <Select.Item key={item.value} item={item}>
                  {item.label}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Positioner>
        </Portal>
      </Select.Root>
    </Box>
  );
}

export function DestinationPicker({ boards, value, onChange }: DestinationPickerProps) {
  const board = boards.find(({ id }) => id === value.boardId);

  return (
    <VStack gap="2" alignItems="stretch" mt="2">
      <Text fontSize="sm" fontWeight="medium">
        Destination
      </Text>
      <HStack gap="2" flexWrap={{ base: 'wrap', md: 'nowrap' }}>
        <Picker
          label="Board"
          options={boards}
          placeholder="Inbox (select a board)"
          value={value.boardId}
          onChange={(boardId) => {
            const columns = boards.find(({ id }) => id === boardId)?.columns ?? [];
            onChange({ boardId, columnId: pickCaptureColumn(columns)?.id ?? '' });
          }}
        />
        {board && (
          <Picker
            label="Column"
            options={sortColumns(board.columns, board.columnOrder)}
            placeholder="Select column"
            value={value.columnId}
            onChange={(columnId) => onChange({ ...value, columnId })}
          />
        )}
      </HStack>
    </VStack>
  );
}
