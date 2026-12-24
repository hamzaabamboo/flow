import { lazy, Suspense } from 'react';
import { Plus, Search } from 'lucide-react';
import { Box, HStack } from 'styled-system/jsx';
import { useSpace } from '../../contexts/SpaceContext';
import { Button } from '../ui/button';
import { IconButton } from '../ui/icon-button';
import { Kbd } from '../ui/kbd';
import { Text } from '../ui/text';
import { ColorModeToggle } from './ColorModeToggle';
import { RunningTimerButton } from './TimerEntry';

const NotificationDropdown = lazy(() =>
  import('./NotificationDropdown').then((m) => ({ default: m.NotificationDropdown }))
);

interface TopBarProps {
  onAdd: () => void;
  onOpenCommandBar: () => void;
  onOpenTimer: () => void;
}

export function TopBar({ onAdd, onOpenCommandBar, onOpenTimer }: TopBarProps) {
  const { currentSpace } = useSpace();

  return (
    <HStack
      as="header"
      zIndex="50"
      position="sticky"
      top="0"
      gap={{ base: '0', lg: '2' }}
      borderColor="border.subtle"
      borderBottomWidth="1px"
      h="var(--top-bar-height)"
      pr={{ base: '1', lg: '6' }}
      pl={{ base: '3', lg: '6' }}
      bg="bg.default"
    >
      <HStack display={{ base: 'flex', lg: 'none' }} gap="2" minW="0">
        <img src="/logo-no-bg.svg" alt="HamFlow" width={24} height={24} />
        <Text color="colorPalette.text" fontWeight="semibold" textTransform="capitalize">
          {currentSpace}
        </Text>
      </HStack>

      <Button
        variant="outline"
        size="xs"
        onClick={onOpenCommandBar}
        aria-label="Search or run a command"
        display={{ base: 'none', lg: 'inline-flex' }}
        justifyContent="flex-start"
        borderColor="border.default"
        w="360px"
        color="fg.muted"
        fontWeight="normal"
        bg="bg.canvas"
      >
        <Search />
        Search or run a command
        <Kbd size="sm" ml="auto">
          ⌘K
        </Kbd>
      </Button>

      <Box flex="1" />
      <RunningTimerButton onClick={onOpenTimer} />

      <IconButton
        variant="ghost"
        size="sm"
        onClick={onOpenCommandBar}
        aria-label="Search or run a command"
        display={{ base: 'inline-flex', lg: 'none' }}
        w="11"
        h="11"
      >
        <Search />
      </IconButton>
      <ColorModeToggle />
      <Suspense fallback={<Box w={{ base: '11', lg: '9' }} h={{ base: '11', lg: '9' }} />}>
        <NotificationDropdown />
      </Suspense>
      <Button
        size="xs"
        onClick={onAdd}
        display={{ base: 'none', lg: 'inline-flex' }}
        ml="1"
        title="Add task (Ctrl N)"
      >
        <Plus />
        Add task
        <Box
          as="kbd"
          borderColor="colorPalette.fg/50"
          borderRadius="l1"
          borderWidth="1px"
          px="1"
          fontFamily="inherit"
          fontSize="2xs"
          fontWeight="medium"
        >
          Ctrl N
        </Box>
      </Button>
    </HStack>
  );
}
