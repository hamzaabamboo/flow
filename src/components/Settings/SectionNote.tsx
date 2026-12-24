import type { ReactNode } from 'react';
import { HStack } from 'styled-system/jsx';
import { Button } from '../ui/button';
import { Text } from '../ui/text';

export function SectionNote({ children }: { children: ReactNode }) {
  return (
    <Text py="3" px="3.5" color="fg.muted" fontSize="sm">
      {children}
    </Text>
  );
}

export function SectionLoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <HStack columnGap="3" rowGap="1" flexWrap="wrap" py="2" px="3.5">
      <Text role="alert" flex="1 1 200px" color="fg.muted" fontSize="sm">
        {message}
      </Text>
      <Button variant="outline" size="sm" h={{ base: '11', lg: '9' }} onClick={onRetry}>
        Try again
      </Button>
    </HStack>
  );
}
