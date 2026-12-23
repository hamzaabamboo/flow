import { HStack, VStack } from 'styled-system/jsx';
import { Text } from '../ui/text';
import type { AgendaStats } from './agendaEvents';
import { AgendaSection } from './AgendaSection';

interface StatsCardProps {
  title: string;
  stats: AgendaStats;
}

export function StatsCard({ title, stats }: StatsCardProps) {
  const rows = [
    { label: 'To do', value: stats.todo },
    ...(stats.overdue > 0 ? [{ label: 'Overdue', value: stats.overdue }] : []),
    { label: 'Completed', value: `${stats.completed}/${stats.total}` }
  ];

  return (
    <AgendaSection title={title}>
      <VStack gap="1.5" alignItems="stretch" py="3" px="3.5">
        {rows.map(({ label, value }) => (
          <HStack key={label} justifyContent="space-between">
            <Text color="fg.muted" fontSize="sm">
              {label}
            </Text>
            <Text fontSize="sm" fontWeight="semibold" fontVariantNumeric="tabular-nums">
              {value}
            </Text>
          </HStack>
        ))}
      </VStack>
    </AgendaSection>
  );
}
