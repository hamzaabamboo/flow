import { Box, Divider, HStack, VStack } from 'styled-system/jsx';
import { Text } from '../ui/text';
import { AccountRow, NavLinks, ToolRows } from './NavRows';
import { SIDEBAR_ITEMS } from './navigation';
import { SpaceSwitch } from './SpaceSwitch';
import { TimerPopover } from './TimerEntry';

interface SidebarContentProps {
  onOpenCommandBar: () => void;
}

export function SidebarContent({ onOpenCommandBar }: SidebarContentProps) {
  return (
    <VStack gap="2" alignItems="stretch" h="full" py="3" px="2.5" overflowY="auto">
      <HStack gap="2" px="2" pb="1">
        <img src="/logo-no-bg.svg" alt="" width={24} height={24} />
        <Text fontSize="md" fontWeight="semibold">
          HamFlow
        </Text>
      </HStack>
      <SpaceSwitch />
      <Box as="nav" aria-label="Main" flex="1">
        <NavLinks items={SIDEBAR_ITEMS} />
      </Box>
      <Divider color="border.subtle" />
      <ToolRows onOpenCommandBar={onOpenCommandBar} timer={<TimerPopover />} />
      <Divider color="border.subtle" />
      <AccountRow />
    </VStack>
  );
}
