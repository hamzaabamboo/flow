import { VStack } from 'styled-system/jsx';
import { Button } from '../ui/button';
import { Skeleton } from '../ui/skeleton';
import { Text } from '../ui/text';
import { AgendaSection } from './AgendaSection';

const SKELETON_ROWS = ['a', 'b', 'c', 'd', 'e', 'f'];

export function AgendaLoading({ title }: { title: string }) {
  return (
    <AgendaSection title={title}>
      <VStack role="status" aria-label="Loading tasks" gap="2.5" alignItems="stretch" p="3.5">
        {SKELETON_ROWS.map((row) => (
          <Skeleton key={row} h="7" />
        ))}
      </VStack>
    </AgendaSection>
  );
}

export function AgendaLoadError({ title, onRetry }: { title: string; onRetry: () => void }) {
  return (
    <AgendaSection title={title}>
      <VStack role="alert" gap="3" py="8" px="3.5">
        <Text color="fg.muted" fontSize="sm">
          The tasks could not be loaded.
        </Text>
        <Button variant="outline" size="sm" h={{ base: '11', md: '9' }} onClick={onRetry}>
          Retry
        </Button>
      </VStack>
    </AgendaSection>
  );
}
