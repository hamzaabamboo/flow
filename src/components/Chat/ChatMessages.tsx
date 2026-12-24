import { useEffect, useRef } from 'react';
import { RotateCcw } from 'lucide-react';
import { Box, HStack, VStack } from 'styled-system/jsx';
import type { Space } from '../../contexts/SpaceContext';
import { Button } from '../ui/button';
import { LinkifiedText } from '../ui/linkified-text';
import { Spinner } from '../ui/spinner';
import { Text } from '../ui/text';
import { ChatSuggestion } from './ChatSuggestion';
import type { ChatMessage, SuggestionStatus } from './useChat';

interface ChatMessagesProps {
  messages: ChatMessage[];
  space: Space;
  isWaiting: boolean;
  isUnanswered: boolean;
  problem: string;
  onRetry: () => void;
  onSettle: (id: string, status: SuggestionStatus) => void;
}

export function ChatMessages({
  messages,
  space,
  isWaiting,
  isUnanswered,
  problem,
  onRetry,
  onSettle
}: ChatMessagesProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.length, isWaiting, space]);

  return (
    <Box ref={listRef} flex="1" minH="0" overflowY="auto">
      <VStack role="log" aria-label="Conversation" gap="4" alignItems="stretch" py="2">
        {messages.length === 0 && (
          <Text py="8" color="fg.muted" textAlign="center" textWrap="balance">
            Ask about your {space} tasks, or say what to add, move or complete. Nothing changes
            until you confirm it.
          </Text>
        )}

        {messages.map(({ id, role, content, suggestion, status = 'open' }) => (
          <VStack
            key={id}
            gap="2"
            data-role={role}
            alignSelf="flex-start"
            alignItems="flex-start"
            maxW={{ base: '92%', md: '80%' }}
            css={{ '&[data-role=user]': { alignSelf: 'flex-end', alignItems: 'flex-end' } }}
          >
            <LinkifiedText
              data-role={role}
              borderRadius="l3"
              py="2"
              px="4"
              bg="bg.muted"
              whiteSpace="pre-wrap"
              wordBreak="break-word"
              css={{ '&[data-role=user]': { bg: 'colorPalette.subtle' } }}
            >
              {content}
            </LinkifiedText>
            {suggestion && (
              <ChatSuggestion
                suggestion={suggestion}
                status={status}
                space={space}
                onSettle={(next) => onSettle(id, next)}
              />
            )}
          </VStack>
        ))}

        {isWaiting && (
          <HStack gap="2" color="fg.muted">
            <Spinner size="sm" />
            <Text fontSize="sm">Thinking...</Text>
          </HStack>
        )}

        {isUnanswered && (
          <HStack gap="3" justifyContent="flex-end">
            <Text color="fg.muted" fontSize="sm">
              {problem}
            </Text>
            <Button variant="outline" size="sm" onClick={onRetry} h={{ base: '11', lg: '9' }}>
              <RotateCcw width="16" height="16" />
              Try again
            </Button>
          </HStack>
        )}
      </VStack>
    </Box>
  );
}
