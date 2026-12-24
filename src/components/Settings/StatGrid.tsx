import type { ReactNode } from 'react';
import { css } from 'styled-system/css';
import { Text } from '../ui/text';

const grid = css({
  display: 'grid',
  columnGap: '3',
  rowGap: '3',
  gridTemplateColumns: {
    base: 'repeat(2, minmax(0, 1fr))',
    md: 'repeat(4, minmax(0, 1fr))'
  },
  py: '3',
  px: '3.5',
  '&[data-count="3"]': { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }
});

interface StatGridProps {
  stats: { label: string; value: ReactNode }[];
}

export function StatGrid({ stats }: StatGridProps) {
  return (
    <div className={grid} data-count={stats.length}>
      {stats.map(({ label, value }) => (
        <div key={label}>
          <Text color="fg.muted" fontSize="xs" fontWeight="medium">
            {label}
          </Text>
          <Text fontSize="lg" fontWeight="semibold" fontVariantNumeric="tabular-nums">
            {value}
          </Text>
        </div>
      ))}
    </div>
  );
}
