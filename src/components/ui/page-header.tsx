import { useEffect, type ReactNode } from 'react';
import { Box, Flex, HStack } from 'styled-system/jsx';
import { Heading } from './heading';
import { Text } from './text';

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  documentTitle?: string;
  leading?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({
  title,
  description,
  documentTitle,
  leading,
  actions
}: PageHeaderProps) {
  const pageTitle = documentTitle ?? title;

  useEffect(() => {
    document.title = `${pageTitle} · HamFlow`;
  }, [pageTitle]);

  return (
    <Flex
      columnGap="3"
      rowGap="2"
      justifyContent="space-between"
      alignItems="center"
      flexWrap="wrap"
      width="full"
      minW="0"
    >
      <HStack gap="2" flex="1 1 240px" alignItems="center" minW="0">
        {leading}
        <Box minW="0">
          <Heading
            as="h1"
            fontSize={{ base: 'lg', md: 'xl' }}
            fontWeight="semibold"
            lineHeight="1.25"
            lineClamp={2}
            overflowWrap="anywhere"
          >
            {title}
          </Heading>
          {description && (
            <Text color="fg.muted" fontSize="sm" lineClamp={1}>
              {description}
            </Text>
          )}
        </Box>
      </HStack>
      {actions && (
        <HStack gap="2" flexWrap="wrap" minW="0">
          {actions}
        </HStack>
      )}
    </Flex>
  );
}
