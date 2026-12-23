import { Moon } from 'lucide-react';
import { VStack, HStack } from '../../../styled-system/jsx';
import * as Card from '../ui/styled/card';
import { Button } from '../ui/button';
import { Heading } from '../ui/heading';
import { Text } from '../ui/text';
import { useColorMode } from '../../contexts/ColorModeContext';
import { useSpace } from '../../contexts/SpaceContext';

const THEMES = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' }
] as const;

export function AppearanceSettings() {
  const { colorMode, setColorMode } = useColorMode();
  const { currentSpace } = useSpace();

  return (
    <Card.Root>
      <Card.Header>
        <HStack gap="2">
          <Moon width="20" height="20" />
          <Heading size="lg">Appearance</Heading>
        </HStack>
      </Card.Header>
      <Card.Body>
        <VStack gap="4" alignItems="stretch">
          <HStack justifyContent="space-between">
            <VStack gap="1" alignItems="start">
              <Text fontWeight="medium">Theme</Text>
              <Text color="fg.muted" fontSize="sm">
                Saved on this device
              </Text>
            </VStack>
            <HStack gap="2">
              {THEMES.map(({ value, label }) => (
                <Button
                  key={value}
                  variant={colorMode === value ? 'solid' : 'outline'}
                  size="sm"
                  aria-pressed={colorMode === value}
                  onClick={() => setColorMode(value)}
                >
                  {label}
                </Button>
              ))}
            </HStack>
          </HStack>

          <HStack justifyContent="space-between">
            <VStack gap="1" alignItems="start">
              <Text fontWeight="medium">Default space</Text>
              <Text color="fg.muted" fontSize="sm">
                HamFlow opens in the space you used last on this device
              </Text>
            </VStack>
            <Text textTransform="capitalize">{currentSpace}</Text>
          </HStack>
        </VStack>
      </Card.Body>
    </Card.Root>
  );
}
