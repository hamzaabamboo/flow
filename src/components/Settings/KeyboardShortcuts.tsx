import { Keyboard } from 'lucide-react';
import { VStack, HStack } from '../../../styled-system/jsx';
import * as Card from '../ui/styled/card';
import { Heading } from '../ui/heading';
import { Text } from '../ui/text';

const SHORTCUTS = [
  { action: 'Open command bar', keys: '⌘K or Ctrl+K' },
  { action: 'Quick add task', keys: 'Ctrl+N' }
];

export function KeyboardShortcuts() {
  return (
    <Card.Root>
      <Card.Header>
        <HStack gap="2">
          <Keyboard width="20" height="20" />
          <Heading size="lg">Keyboard Shortcuts</Heading>
        </HStack>
      </Card.Header>
      <Card.Body>
        <VStack gap="3" alignItems="stretch">
          {SHORTCUTS.map(({ action, keys }) => (
            <HStack key={action} justifyContent="space-between">
              <Text fontSize="sm">{action}</Text>
              <Text
                borderRadius="md"
                py="1"
                px="2"
                color="fg.muted"
                fontFamily="mono"
                fontSize="sm"
                bg="bg.subtle"
              >
                {keys}
              </Text>
            </HStack>
          ))}
        </VStack>
      </Card.Body>
    </Card.Root>
  );
}
