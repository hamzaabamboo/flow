import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { navigate } from 'vike/client/router';
import { Box, HStack, VStack } from 'styled-system/jsx';
import type { Space } from '../../contexts/SpaceContext';
import { useToaster } from '../../contexts/ToasterContext';
import { getCommandAction, type CommandSuggestion } from '../CommandBar/commandActions';
import { useRunCommand } from '../CommandBar/useRunCommand';
import { Button } from '../ui/button';
import { Text } from '../ui/text';
import type { SuggestionStatus } from './useChat';

interface ChatSuggestionProps {
  suggestion: CommandSuggestion;
  status: SuggestionStatus;
  space: Space;
  onSettle: (status: SuggestionStatus) => void;
}

export function ChatSuggestion({ suggestion, status, space, onSettle }: ChatSuggestionProps) {
  const [isSaving, setIsSaving] = useState(false);
  const runAction = useRunCommand();
  const { toast } = useToaster();
  const { action, data, description } = suggestion;
  const { label, icon, success } = getCommandAction(action);

  const confirm = async () => {
    if (action === 'list_tasks') {
      onSettle('confirmed');
      await navigate(String(data.path));
      return;
    }

    setIsSaving(true);
    const outcome = await runAction(action, data, space);
    setIsSaving(false);
    if (!outcome.ok) {
      toast?.(outcome.error, { type: 'error' });
      return;
    }
    onSettle('confirmed');
    toast?.(outcome.boardId ? 'Task added to the board' : success, { type: 'success' });
  };

  return (
    <Box
      borderColor="border.subtle"
      borderRadius="l3"
      borderWidth="1px"
      w="full"
      p="4"
      bg="bg.default"
    >
      <VStack gap="3" alignItems="stretch">
        <HStack gap="2">
          {icon}
          <Text fontWeight="semibold">{label}</Text>
        </HStack>
        <Text color="fg.muted" fontSize="sm" wordBreak="break-word">
          {description}
        </Text>
        {status === 'open' ? (
          <HStack gap="2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void confirm()}
              disabled={isSaving}
              h={{ base: '11', lg: '9' }}
              color="colorPalette.text"
            >
              <Check width="16" height="16" />
              Confirm
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onSettle('dismissed')}
              disabled={isSaving}
              h={{ base: '11', lg: '9' }}
            >
              <X width="16" height="16" />
              Dismiss
            </Button>
          </HStack>
        ) : (
          <Text color="fg.muted" fontSize="sm" fontWeight="medium">
            {status === 'confirmed' ? 'Confirmed' : 'Dismissed'}
          </Text>
        )}
      </VStack>
    </Box>
  );
}
