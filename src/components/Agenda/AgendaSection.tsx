import { useId, type ReactNode } from 'react';
import { HStack } from 'styled-system/jsx';
import * as Card from '../ui/styled/card';
import { Heading } from '../ui/heading';
import { Text } from '../ui/text';

interface AgendaSectionProps {
  title: string;
  meta?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}

export function AgendaSection({ title, meta, actions, children }: AgendaSectionProps) {
  const headingId = useId();

  return (
    <Card.Root as="section" aria-labelledby={headingId} w="full" overflow="visible">
      <HStack gap="2" borderColor="border.subtle" borderBottomWidth="1px" minH="11" py="1" px="3.5">
        <Heading as="h2" id={headingId} fontSize="sm" fontWeight="semibold">
          {title}
        </Heading>
        {meta && (
          <Text flex="1" color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums">
            {meta}
          </Text>
        )}
        {actions && <HStack ml="auto">{actions}</HStack>}
      </HStack>
      {children}
    </Card.Root>
  );
}
