import { Select, createListCollection } from '../ui/select';
import { Text } from '../ui/text';
import { Box } from 'styled-system/jsx';
import type { Column } from '../../shared/types';
import { pickCaptureColumn } from '../../shared/utils/captureColumn';

export interface BoardOption {
  id: string;
  name: string;
  columns: Column[];
}

interface SelectFieldProps {
  label: string;
  placeholder: string;
  options: Array<{ id: string; name: string }>;
  value: string;
  onChange: (id: string) => void;
}

function SelectField({ label, placeholder, options, value, onChange }: SelectFieldProps) {
  const items = options.map((option) => ({ label: option.name, value: option.id }));

  return (
    <Box>
      <Text mb="1" fontSize="sm" fontWeight="medium">
        {label}
      </Text>
      <Select.Root
        collection={createListCollection({ items })}
        value={value ? [value] : []}
        onValueChange={(details) => onChange(details.value[0])}
      >
        <Select.Control>
          <Select.Trigger w="full">
            <Select.ValueText placeholder={placeholder} />
          </Select.Trigger>
        </Select.Control>
        <Select.Positioner>
          <Select.Content>
            {items.map((item) => (
              <Select.Item key={item.value} item={item}>
                <Select.ItemText>{item.label}</Select.ItemText>
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Positioner>
      </Select.Root>
    </Box>
  );
}

interface TaskLocationFieldsProps {
  boards?: BoardOption[];
  columns: Column[];
  boardId: string;
  columnId: string;
  onChange: (location: { boardId: string; columnId: string }) => void;
}

export function TaskLocationFields({
  boards,
  columns,
  boardId,
  columnId,
  onChange
}: TaskLocationFieldsProps) {
  return (
    <>
      <input type="hidden" name="columnId" value={columnId} />
      {boards && boards.length > 0 && (
        <SelectField
          label="Board"
          placeholder="Select Board"
          options={boards}
          value={boardId}
          onChange={(id) =>
            onChange({
              boardId: id,
              columnId:
                pickCaptureColumn(boards.find((board) => board.id === id)?.columns ?? [])?.id ?? ''
            })
          }
        />
      )}
      {columns.length > 0 && (
        <SelectField
          label="Column"
          placeholder="Select Column"
          options={columns}
          value={columnId}
          onChange={(id) => onChange({ boardId, columnId: id })}
        />
      )}
    </>
  );
}
