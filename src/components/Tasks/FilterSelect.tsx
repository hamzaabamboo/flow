import { Portal } from '@ark-ui/react/portal';
import { createListCollection, Select } from '../ui/select';

interface FilterSelectProps {
  placeholder: string;
  options: Array<{ label: string; value: string }>;
  value: string;
  onChange: (value: string) => void;
}

export function FilterSelect({ placeholder, options, value, onChange }: FilterSelectProps) {
  return (
    <Select.Root
      collection={createListCollection({ items: options })}
      value={[value]}
      onValueChange={(details) => onChange(details.value[0])}
    >
      <Select.Label srOnly>{placeholder}</Select.Label>
      <Select.Control>
        <Select.Trigger h={{ base: '11', md: '9' }} fontSize="sm">
          <Select.ValueText
            placeholder={placeholder}
            textOverflow="ellipsis"
            whiteSpace="nowrap"
            overflow="hidden"
          />
        </Select.Trigger>
      </Select.Control>
      <Portal>
        <Select.Positioner>
          <Select.Content>
            {options.map((option) => (
              <Select.Item key={option.value} item={option}>
                <Select.ItemText>{option.label}</Select.ItemText>
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Positioner>
      </Portal>
    </Select.Root>
  );
}
