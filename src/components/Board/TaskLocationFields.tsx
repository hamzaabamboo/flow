import { Portal } from '@ark-ui/react/portal';
import { Select, createListCollection } from '../ui/select';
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
    <Select.Root
      lazyMount
      unmountOnExit
      collection={createListCollection({ items })}
      value={value ? [value] : []}
      onValueChange={(details) => onChange(details.value[0])}
      gap="1"
    >
      <Select.Label>{label}</Select.Label>
      <Select.Control>
        <Select.Trigger w="full">
          <Select.ValueText placeholder={placeholder} />
        </Select.Trigger>
      </Select.Control>
      <Portal>
        <Select.Positioner>
          <Select.Content>
            {items.map((item) => (
              <Select.Item key={item.value} item={item}>
                <Select.ItemText>{item.label}</Select.ItemText>
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Positioner>
      </Portal>
    </Select.Root>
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
