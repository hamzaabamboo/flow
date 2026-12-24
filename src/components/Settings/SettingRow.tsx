import type { ReactNode } from 'react';
import { Box, HStack } from 'styled-system/jsx';
import { Heading } from '../ui/heading';
import { Text } from '../ui/text';

interface SettingRowProps {
  title: ReactNode;
  titleId?: string;
  description?: ReactNode;
  children?: ReactNode;
}

export function SettingRow({ title, titleId, description, children }: SettingRowProps) {
  return (
    <HStack
      columnGap="4"
      rowGap="1"
      flexWrap="wrap"
      borderColor="border.subtle"
      borderTopWidth="1px"
      minH={{ base: '14', lg: '12' }}
      py="1.5"
      px="3.5"
      _first={{ borderTopWidth: '0' }}
    >
      <Box flex="1 1 200px" minW="0">
        <Text id={titleId} fontSize="sm" fontWeight="medium" overflowWrap="anywhere">
          {title}
        </Text>
        {description && (
          <Text color="fg.muted" fontSize="sm" overflowWrap="anywhere">
            {description}
          </Text>
        )}
      </Box>
      {children && (
        <HStack gap="2" flexWrap="wrap" ml="auto">
          {children}
        </HStack>
      )}
    </HStack>
  );
}

export function SettingGroupTitle({ title, description }: { title: string; description: string }) {
  return (
    <Box
      borderColor="border.subtle"
      borderTopWidth="1px"
      py="2"
      px="3.5"
      bg="bg.subtle"
      _first={{ borderTopWidth: '0' }}
    >
      <Heading as="h3" fontSize="sm" fontWeight="medium">
        {title}
      </Heading>
      <Text color="fg.muted" fontSize="xs">
        {description}
      </Text>
    </Box>
  );
}
