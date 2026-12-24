import React from 'react';
import { Check, X, Inbox } from 'lucide-react';
import { HStack, VStack, Box } from 'styled-system/jsx';
import type { BoardWithColumns } from '../../shared/types';
import { SectionLoadError } from '../Settings/SectionNote';
import { Button } from '../ui/button';
import { Text } from '../ui/text';
import { getCommandAction, type CommandSuggestion } from './commandActions';
import { DestinationPicker, type Destination } from './DestinationPicker';

interface SuggestionPanelProps {
  suggestion: CommandSuggestion;
  sessionCommands: string[];
  boards: BoardWithColumns[];
  boardsFailed: boolean;
  destination: Destination;
  isSaving: boolean;
  onRetryBoards: () => void;
  onDestinationChange: (destination: Destination) => void;
  onAccept: () => void;
  onReject: () => void;
  onSendToInbox: () => void;
}

export function SuggestionPanel({
  suggestion,
  sessionCommands,
  boards,
  boardsFailed,
  destination,
  isSaving,
  onRetryBoards,
  onDestinationChange,
  onAccept,
  onReject,
  onSendToInbox
}: SuggestionPanelProps) {
  const { label, icon } = getCommandAction(suggestion.action);
  const isTask = suggestion.action === 'create_task';
  const { title, message } = suggestion.data;

  return (
    <VStack gap="4" alignItems="stretch" p="6">
      {sessionCommands.length > 0 && (
        <Box
          bg="bg.muted"
          borderRadius="sm"
          p="2"
          borderLeftWidth="3px"
          borderLeftColor="colorPalette.default"
        >
          <HStack gap="2" flexWrap="wrap">
            {sessionCommands.map((command, index) => (
              <React.Fragment key={sessionCommands.slice(0, index + 1).join('\n')}>
                {index > 0 && (
                  <Text fontSize="xs" color="fg.muted">
                    →
                  </Text>
                )}
                <Text fontSize="xs" color="fg.muted">
                  {command}
                </Text>
              </React.Fragment>
            ))}
          </HStack>
        </Box>
      )}

      <VStack gap="2" alignItems="stretch">
        <HStack gap="2">
          {icon}
          <Text fontSize="lg" fontWeight="semibold">
            {label}
          </Text>
        </HStack>

        {typeof title === 'string' && <Text fontSize="md">{title}</Text>}
        {typeof message === 'string' && <Text fontSize="md">{message}</Text>}
        {suggestion.description && (
          <Text color="fg.muted" fontSize="sm">
            {suggestion.description}
          </Text>
        )}

        {isTask && boards.length > 0 && (
          <DestinationPicker boards={boards} value={destination} onChange={onDestinationChange} />
        )}
        {isTask && boardsFailed && (
          <SectionLoadError message="Could not load your boards." onRetry={onRetryBoards} px="0" />
        )}
      </VStack>

      <VStack gap="2" alignItems="stretch">
        <HStack gap="2" justify="space-between" flexWrap="wrap">
          <Button variant="outline" onClick={onReject} disabled={isSaving}>
            <X width="16" height="16" />
            Cancel
          </Button>
          <HStack gap="2" flexWrap="wrap">
            {isTask && (
              <Button variant="outline" onClick={onSendToInbox} disabled={isSaving}>
                <Inbox width="16" height="16" />
                Send to Inbox
              </Button>
            )}
            <Button variant="solid" onClick={onAccept} disabled={isSaving}>
              <Check width="16" height="16" />
              Confirm
            </Button>
          </HStack>
        </HStack>
        <Text color="fg.muted" fontSize="xs" textAlign="center" pt="1">
          💡 Tip: Type follow-up commands like "today", "high priority", or "add to Engineering
          board" to refine this task
        </Text>
      </VStack>
    </VStack>
  );
}
