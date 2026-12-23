import { Center } from 'styled-system/jsx';
import { Button } from '../ui/button';
import { Spinner } from '../ui/spinner';
import { Text } from '../ui/text';

export function PageLoading({ label }: { label: string }) {
  return (
    <Center role="status" minH="40vh">
      <Spinner size="lg" label={label} />
    </Center>
  );
}

export function PageLoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Center flexDirection="column" gap="3" minH="40vh">
      <Text role="alert" color="fg.muted" fontSize="sm" textAlign="center">
        {message}
      </Text>
      <Button variant="outline" size="sm" h={{ base: '11', lg: '9' }} onClick={onRetry}>
        Try again
      </Button>
    </Center>
  );
}
