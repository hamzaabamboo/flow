import type { ComponentProps } from 'react';
import { Box } from 'styled-system/jsx';
import { SidebarContent } from './SidebarContent';

export function Sidebar(props: ComponentProps<typeof SidebarContent>) {
  return (
    <Box
      as="aside"
      display={{ base: 'none', lg: 'block' }}
      zIndex="40"
      position="fixed"
      top="0"
      left="0"
      borderColor="border.subtle"
      borderRightWidth="1px"
      w="232px"
      h="100dvh"
      bg="bg.default"
    >
      <SidebarContent {...props} />
    </Box>
  );
}
