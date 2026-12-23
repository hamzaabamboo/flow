import type { KeyboardEvent, FormEvent } from 'react';
import { useState, useRef, useEffect } from 'react';
import { addDays, startOfDay } from 'date-fns';
import { Sparkles, Loader2, ArrowRight } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useSpace } from '../../contexts/SpaceContext';
import { useToaster } from '../../contexts/ToasterContext';
import { Input } from '../ui/input';
import { Text } from '../ui/text';
import { Button } from '../ui/button';
import { Spinner } from '../ui/spinner';
import { Dialog } from '../ui/dialog';
import { TaskDialog } from '../Board/TaskDialog';
import { HStack, VStack, Box } from 'styled-system/jsx';
import type { Task } from '../../shared/types';
import { jstToUtc, nowInJst } from '../../shared/utils/timezone';
import { api } from '../../api/client';
import { refreshTaskViews } from './refreshTaskViews';

interface QuickAddDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const COMMAND_PREFIX = 'Add task: ';

const tomorrowInJst = () => jstToUtc(startOfDay(addDays(nowInJst(), 1))).toISOString();

export function QuickAddDialog({ open, onOpenChange }: QuickAddDialogProps) {
  const [input, setInput] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [draft, setDraft] = useState<Task | null>(null);
  const [showTaskDialog, setShowTaskDialog] = useState(false);
  const { currentSpace } = useSpace();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const parseRequest = useRef(0);
  const isSubmitting = useRef(false);
  const { toast } = useToaster();

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 100);
    } else {
      parseRequest.current += 1;
      setInput('');
      setIsParsing(false);
    }
  }, [open]);

  const parseInput = async () => {
    const text = input.trim();
    if (!text) return;

    parseRequest.current += 1;
    const request = parseRequest.current;
    setIsParsing(true);

    const parsed: Task = {
      id: '',
      title: text,
      dueDate: tomorrowInJst(),
      priority: 'medium',
      labels: [],
      columnId: '',
      space: currentSpace,
      subtasks: []
    };

    try {
      const { data: result, error } = await api.api.command.post({
        command: `${COMMAND_PREFIX}${text}`,
        space: currentSpace
      });
      if (error || !result) throw new Error('Command parsing failed');

      if (result.action === 'create_task') {
        const { title, description, deadline, priority, labels, link, columnId } =
          result.data as Partial<Task> & { deadline?: string };

        parsed.title = title?.replace(COMMAND_PREFIX, '') || text;
        parsed.description = description;
        parsed.dueDate = deadline || parsed.dueDate;
        parsed.priority = priority || parsed.priority;
        parsed.labels = labels || [];
        parsed.link = link;
        parsed.columnId = columnId || '';
      }
    } catch (error) {
      console.error('Failed to parse input:', error);
      if (parseRequest.current === request) {
        toast?.('Failed to parse input. Opening task dialog with raw input.', { type: 'warning' });
      }
    }

    if (parseRequest.current !== request) return;

    setIsParsing(false);
    setDraft(parsed);
    onOpenChange(false);
    setTimeout(() => setShowTaskDialog(true), 100);
  };

  const handleTaskSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting.current) return;
    isSubmitting.current = true;

    const formData = new FormData(e.currentTarget);
    const field = (name: string) => (formData.get(name) as string | null) || undefined;

    try {
      const { error } = await api.api.tasks.post({
        title: formData.get('title') as string,
        description: field('description'),
        dueDate: field('dueDate'),
        priority: field('priority'),
        labels: JSON.parse(field('labels') ?? '[]'),
        subtasks: JSON.parse(field('subtasks') ?? '[]'),
        columnId: field('columnId'),
        reminderMinutesBefore: field('createReminder') === 'true' ? 60 : undefined,
        recurringPattern: field('recurringPattern'),
        recurringEndDate: field('recurringEndDate'),
        link: field('link')
      });
      if (error) throw new Error('Task creation failed');

      toast?.('Task created successfully!', { type: 'success' });
      void refreshTaskViews(queryClient);
      setShowTaskDialog(false);
      setDraft(null);
    } catch (error) {
      console.error('Failed to create task:', error);
      toast?.('Failed to create task', { type: 'error' });
    } finally {
      isSubmitting.current = false;
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (!isParsing && input.trim()) {
        void parseInput();
      }
    } else if (e.key === 'Escape') {
      onOpenChange(false);
    }
  };

  return (
    <>
      {/* Quick Input Dialog */}
      {open && (
        <Dialog.Root open={open} onOpenChange={(details) => onOpenChange(details.open)}>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content maxW="xl" p="0">
              <VStack gap="0" alignItems="stretch">
                {/* Header */}
                <HStack
                  gap="2"
                  borderColor="border.default"
                  borderBottomWidth="1px"
                  p="4"
                  bg="bg.subtle"
                >
                  <Sparkles width="20" height="20" color="colorPalette.default" />
                  <Text fontSize="lg" fontWeight="semibold">
                    Quick Add
                  </Text>
                </HStack>

                {/* Input Section */}
                <VStack gap="4" alignItems="stretch" p="6">
                  <Input
                    ref={inputRef}
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Type something quick... (e.g., 'deploy staging tomorrow high priority')"
                    disabled={isParsing}
                    size="lg"
                  />

                  <Text color="fg.muted" fontSize="sm">
                    ✨ AI will parse your input and open the task dialog with pre-filled fields
                  </Text>

                  <HStack gap="2" justify="flex-end">
                    <Button
                      variant="outline"
                      onClick={() => onOpenChange(false)}
                      disabled={isParsing}
                    >
                      Cancel
                    </Button>
                    <Button
                      variant="solid"
                      onClick={() => void parseInput()}
                      disabled={!input.trim() || isParsing}
                    >
                      {isParsing ? (
                        <>
                          <Loader2 className="animate-spin" width="16" height="16" />
                          Parsing...
                        </>
                      ) : (
                        <>
                          <ArrowRight width="16" height="16" />
                          Open Task Dialog
                        </>
                      )}
                    </Button>
                  </HStack>
                </VStack>

                {/* Parsing State */}
                {isParsing && (
                  <VStack gap="3" pb="4" textAlign="center">
                    <Box position="relative">
                      <Spinner size="lg" />
                    </Box>
                    <Text color="fg.muted" fontSize="sm">
                      AI is analyzing your input...
                    </Text>
                  </VStack>
                )}
              </VStack>
            </Dialog.Content>
          </Dialog.Positioner>
        </Dialog.Root>
      )}

      {/* Task Dialog with Pre-filled Data */}
      {draft && showTaskDialog && (
        <TaskDialog
          open={showTaskDialog}
          onOpenChange={(isOpen) => {
            setShowTaskDialog(isOpen);
            if (!isOpen) setDraft(null);
          }}
          task={draft}
          onSubmit={(e) => void handleTaskSubmit(e)}
          mode="create"
          defaultColumnId={draft.columnId}
        />
      )}
    </>
  );
}
