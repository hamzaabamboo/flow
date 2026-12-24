import { styled } from 'styled-system/jsx';
import type { Column } from '../../shared/types';
import { Tabs } from '../ui/tabs';
import type { BoardLayout } from './boardLayout';

export const describeCount = (count: number, wipLimit?: number | null) =>
  wipLimit ? `${count}/${wipLimit}` : count;

export const columnElementId = (columnId: string) => `board-column-${columnId}`;

interface ColumnTabsProps {
  columns: Column[];
  layout: BoardLayout;
  selectedId: string;
  onSelect: (columnId: string) => void;
}

export function ColumnTabs({ columns, layout, selectedId, onSelect }: ColumnTabsProps) {
  return (
    <Tabs.Root
      value={selectedId}
      onValueChange={({ value }) => onSelect(value)}
      ids={{ content: columnElementId }}
      flex="1"
      minW="0"
    >
      <Tabs.List aria-label="Columns" gap="1">
        {columns.map((column) => (
          <Tabs.Trigger
            key={column.id}
            value={column.id}
            gap="1.5"
            borderColor="transparent"
            borderBottomWidth="2px"
            h="11"
            minH="11"
            px="2.5"
            pb="0"
            fontSize="sm"
            _selected={{ borderColor: 'colorPalette.default' }}
          >
            {column.name}
            <styled.span color="fg.muted" fontWeight="medium" fontVariantNumeric="tabular-nums">
              {describeCount(layout[column.id].length, column.wipLimit)}
            </styled.span>
          </Tabs.Trigger>
        ))}
      </Tabs.List>
    </Tabs.Root>
  );
}
