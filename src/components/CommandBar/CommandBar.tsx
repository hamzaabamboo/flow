import type { KeyboardEvent } from 'react';
import { useState, useRef, useEffect } from 'react';
import { Mic, Circle } from 'lucide-react';
import { navigate } from 'vike/client/router';
import { useQuery } from '@tanstack/react-query';
import { HStack, VStack, Box } from 'styled-system/jsx';
import { useSpace } from '../../contexts/SpaceContext';
import { useToaster } from '../../contexts/ToasterContext';
import type { BoardWithColumns } from '../../shared/types';
import { api } from '../../api/client';
import { describeAiError } from '../../utils/ai-error';
import { Input } from '../ui/input';
import { IconButton } from '../ui/icon-button';
import { Text } from '../ui/text';
import { Spinner } from '../ui/spinner';
import { Dialog } from '../ui/dialog';
import { getCommandAction, type CommandSuggestion } from './commandActions';
import { NO_DESTINATION, type Destination } from './DestinationPicker';
import { QuickCommands } from './QuickCommands';
import { SuggestionPanel } from './SuggestionPanel';
import { TaskMatches } from './TaskMatches';
import { useCommandHistory } from './useCommandHistory';
import { useRunCommand } from './useRunCommand';
import { useVoiceInput } from './useVoiceInput';

const AGENDA_PATHS = new Set(['/', '/agenda']);
const COMMAND_FAILED = 'Command processing failed. Please try again';

interface CommandBarProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finalFocusEl?: () => HTMLElement | null;
}

export function CommandBar({ open, onOpenChange, finalFocusEl }: CommandBarProps) {
  const [command, setCommand] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [suggestion, setSuggestion] = useState<CommandSuggestion | null>(null);
  const [destination, setDestination] = useState<Destination>(NO_DESTINATION);
  const [sessionCommands, setSessionCommands] = useState<string[]>([]);
  const history = useCommandHistory();
  const processSpoken = useRef<(text: string) => void>(undefined);
  const voice = useVoiceInput((text) => processSpoken.current?.(text));
  const { currentSpace } = useSpace();
  const runAction = useRunCommand();
  const inputRef = useRef<HTMLInputElement>(null);
  const parseRequest = useRef(0);
  const { toast } = useToaster();
  const { cancel: cancelVoice, isListening } = voice;
  const { rewind } = history;

  const {
    data: boards = [],
    isLoadingError: boardsFailed,
    refetch: refetchBoards
  } = useQuery<BoardWithColumns[]>({
    queryKey: ['boards', currentSpace],
    queryFn: async () => {
      const { data, error } = await api.api.boards.get({ query: { space: currentSpace } });
      if (error) throw new Error('Failed to fetch boards');
      return data as unknown as BoardWithColumns[];
    }
  });

  const reset = () => {
    setCommand('');
    setSuggestion(null);
    setSessionCommands([]);
    setDestination(NO_DESTINATION);
  };

  useEffect(() => {
    if (open) return;
    parseRequest.current += 1;
    setCommand('');
    setSuggestion(null);
    setSessionCommands([]);
    setDestination(NO_DESTINATION);
    setIsProcessing(false);
    rewind();
    cancelVoice();
  }, [open, rewind, cancelVoice]);

  useEffect(() => {
    if (!open || isProcessing || isListening) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 100);
    return () => clearTimeout(timer);
  }, [open, isProcessing, isListening]);

  const suggestionData = () => ({
    ...suggestion?.data,
    ...(suggestion?.action === 'create_task' && destination.columnId
      ? { ...destination, directToBoard: true }
      : {})
  });

  const processCommand = async (text: string) => {
    const nextCommand = text.trim();
    if (!nextCommand) return;

    parseRequest.current += 1;
    const request = parseRequest.current;
    setIsProcessing(true);
    let problem = COMMAND_FAILED;

    try {
      const { data, error } = await api.api.command.post({
        command: nextCommand,
        space: currentSpace,
        conversationHistory: suggestion
          ? [
              {
                command: sessionCommands.join(' → '),
                response: { action: suggestion.action, data: suggestionData() }
              }
            ]
          : []
      });
      if (parseRequest.current !== request) return;
      if (error || !data) {
        problem = describeAiError(error, COMMAND_FAILED);
        throw new Error('Command parsing failed');
      }

      const next: CommandSuggestion = data;
      if (next.action === 'list_tasks') {
        onOpenChange(false);
        await navigate(String(next.data.path));
        return;
      }
      if (suggestion && next.understood === false) {
        toast?.('That change was not understood. Try other words', { type: 'warning' });
        return;
      }

      setSuggestion(next);
      setDestination({
        boardId: String(next.data.boardId ?? ''),
        columnId: String(next.data.columnId ?? '')
      });
      setSessionCommands([...sessionCommands, nextCommand]);
      setCommand('');
    } catch (error) {
      console.error('Command processing failed:', error);
      if (parseRequest.current === request) {
        toast?.(problem, { type: 'error' });
      }
    } finally {
      if (parseRequest.current === request) setIsProcessing(false);
    }
  };

  const save = async (action: string, data: Record<string, unknown>, message?: string) => {
    if (isSaving) return;
    setIsSaving(true);

    const outcome = await runAction(action, data, currentSpace);
    setIsSaving(false);
    if (!outcome.ok) {
      toast?.(outcome.error, { type: 'error' });
      return;
    }

    const { boardId } = outcome;
    const { success, path } = getCommandAction(action);
    const boardName = boards.find(({ id }) => id === boardId)?.name;
    const nextPath = boardId ? `/board/${boardId}` : path;
    const staysHere =
      action === 'create_task' && AGENDA_PATHS.has(window.location.pathname) && nextPath;
    toast?.(message ?? (boardId ? `Task added to ${boardName ?? 'board'}` : success), {
      type: 'success',
      ...(staysHere && {
        action: {
          label: boardId ? 'Open board' : 'Open inbox',
          onClick: () => openPage(staysHere)
        }
      })
    });

    history.remember(sessionCommands.join(' → '));
    reset();

    if (staysHere) {
      onOpenChange(false);
      return;
    }
    if (nextPath) {
      onOpenChange(false);
      await navigate(nextPath);
    }
  };

  const handleAccept = () => {
    if (suggestion) void save(suggestion.action, suggestionData());
  };

  const handleSendToInbox = () => {
    if (suggestion) void save('create_inbox_item', suggestion.data, 'Sent to inbox');
  };

  const handleReject = () => {
    reset();
    inputRef.current?.focus();
  };

  const openPage = (path: string) => {
    onOpenChange(false);
    void navigate(path);
  };

  const runCommand = (text: string) => {
    setCommand(text);
    void processCommand(text);
  };

  useEffect(() => {
    processSpoken.current = runCommand;
  });

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !suggestion) {
      const recalled = history.step(e.key === 'ArrowUp' ? 1 : -1);
      if (recalled === null) return;
      e.preventDefault();
      setCommand(recalled);
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (suggestion && !command.trim()) {
        handleAccept();
      } else {
        void processCommand(command);
      }
    } else if (e.key === 'Escape') {
      if (suggestion) {
        handleReject();
      } else {
        onOpenChange(false);
      }
    }
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(details) => onOpenChange(details.open)}
      finalFocusEl={finalFocusEl}
    >
      <Dialog.Backdrop />
      <Dialog.Positioner>
        <Dialog.Content maxW="2xl" p="0">
          <VStack gap="0" alignItems="stretch">
            {/* Input Section */}
            <HStack gap="2" borderColor="border.default" borderBottomWidth="1px" p="4">
              <Input
                ref={inputRef}
                type="text"
                aria-label="Command"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  suggestion
                    ? 'Type follow-up command (e.g., "today", "high priority")...'
                    : 'Type a command or click the mic...'
                }
                disabled={isListening || isProcessing}
                size="lg"
                flex="1"
              />

              <IconButton
                onClick={voice.toggle}
                disabled={isProcessing}
                variant={isListening ? 'solid' : 'outline'}
                aria-label={isListening ? 'Stop voice input' : 'Voice input'}
                size="lg"
                colorPalette={isListening ? 'red' : undefined}
              >
                {isListening ? (
                  <Circle width="20" height="20" fill="currentColor" />
                ) : (
                  <Mic width="20" height="20" />
                )}
              </IconButton>
            </HStack>

            {/* Processing State */}
            {isProcessing && (
              <VStack gap="3" p="8" textAlign="center">
                <Box position="relative">
                  <Spinner size="xl" />
                </Box>
                <VStack gap="1">
                  <Text fontWeight="medium">Thinking...</Text>
                  <Text color="fg.muted" fontSize="sm">
                    AI is processing your command
                  </Text>
                </VStack>
              </VStack>
            )}

            {suggestion && !isProcessing && (
              <SuggestionPanel
                suggestion={suggestion}
                sessionCommands={sessionCommands}
                boards={boards}
                boardsFailed={boardsFailed}
                onRetryBoards={() => void refetchBoards()}
                destination={destination}
                isSaving={isSaving}
                onDestinationChange={setDestination}
                onAccept={handleAccept}
                onReject={handleReject}
                onSendToInbox={handleSendToInbox}
              />
            )}

            {/* Empty State when typing */}
            {!isProcessing && !suggestion && command.trim() && (
              <>
                <Box p="4" textAlign="center">
                  <Text color="fg.muted" fontSize="sm">
                    Press Enter to process command
                  </Text>
                </Box>
                <TaskMatches text={command} onOpen={openPage} />
              </>
            )}

            {!isProcessing && !suggestion && !command.trim() && (
              <QuickCommands recent={history.commands} onRun={runCommand} />
            )}
          </VStack>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}
