import { Box, Flex } from 'styled-system/jsx';
import * as Card from '../ui/styled/card';
import type { summarizeTasks } from './taskList';

export function TaskSummary({ summary }: { summary: ReturnType<typeof summarizeTasks> }) {
  const counts = [
    { label: 'Total Tasks', value: summary.total },
    { label: 'Completed', value: summary.completed },
    { label: 'Urgent', value: summary.urgent },
    { label: 'Due Today', value: summary.dueToday },
    { label: 'Overdue', value: summary.overdue }
  ];

  return (
    <Card.Root>
      <Flex as="dl" columnGap="6" rowGap="1.5" flexWrap="wrap" py="2.5" px="3.5" fontSize="sm">
        {counts.map(({ label, value }) => (
          <Flex key={label} gap="1.5">
            <Box as="dt" color="fg.muted">
              {label}
            </Box>
            <Box
              as="dd"
              data-late={label === 'Overdue' && value > 0}
              fontWeight="semibold"
              fontVariantNumeric="tabular-nums"
              css={{ '&[data-late=true]': { color: 'red.11' } }}
            >
              {value}
            </Box>
          </Flex>
        ))}
      </Flex>
    </Card.Root>
  );
}
