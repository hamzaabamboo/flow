import { useId, type ReactNode } from 'react';
import { HStack } from 'styled-system/jsx';
import * as Card from '../ui/styled/card';
import { Heading } from '../ui/heading';
import { Text } from '../ui/text';

interface PageSectionProps {
  title: string;
  meta?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}

export function PageSection({ title, meta, actions, children }: PageSectionProps) {
  const headingId = useId();

  return (
    <Card.Root as="section" aria-labelledby={headingId} w="full" minW="0">
      <HStack
        columnGap="3"
        rowGap="0.5"
        flexWrap="wrap"
        borderColor="border.subtle"
        borderBottomWidth="1px"
        minH="11"
        py="1"
        px="3.5"
      >
        <Heading as="h2" id={headingId} fontSize="sm" fontWeight="semibold">
          {title}
        </Heading>
        {meta && (
          <Text color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums">
            {meta}
          </Text>
        )}
        {actions && (
          <HStack gap="2" ml="auto">
            {actions}
          </HStack>
        )}
      </HStack>
      {children}
    </Card.Root>
  );
}
