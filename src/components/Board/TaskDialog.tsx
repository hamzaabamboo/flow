import React, { useState, useEffect } from 'react';
import { X, Save, Plus, Calendar, Bell, XCircle } from 'lucide-react';
import { Portal } from '@ark-ui/react/portal';
import { useQuery } from '@tanstack/react-query';
import type { Task, Column, SimpleSubtask } from '../../shared/types';
import { pickCaptureColumn } from '../../shared/utils/captureColumn';
import { toJstDateKey } from '../../shared/utils/timezone';
import { useSpace } from '../../contexts/SpaceContext';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { RadioButtonGroup } from '../ui/radio-button-group';
import { IconButton } from '../ui/icon-button';
import { Text } from '../ui/text';
import { Checkbox } from '../ui/checkbox';
import { QuickDateTimePicker } from '../ui/quick-date-time-picker';
import * as Dialog from '../ui/styled/dialog';
import { Box, VStack, HStack, Grid } from 'styled-system/jsx';
import { NotesSection } from '../Notes/NotesSection';
import { api } from '../../api/client';
import { TaskAdvancedFields } from './TaskAdvancedFields';
import { TaskLocationFields, type BoardOption } from './TaskLocationFields';
import { HOUR_BEFORE } from './taskForm';

interface TaskDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task?: (Task & { reminderMinutesBefore?: number | null }) | null;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  mode: 'create' | 'edit';
  columns?: Column[];
  defaultColumnId?: string;
}

export function TaskDialog({
  open,
  onOpenChange,
  task,
  onSubmit,
  mode,
  columns,
  defaultColumnId
}: TaskDialogProps) {
  const isEdit = mode === 'edit';
  const { currentSpace } = useSpace();
  const [labels, setLabels] = useState<string[]>([]);
  const [subtasks, setSubtasks] = useState<SimpleSubtask[] | undefined>([]);
  const [createReminder, setCreateReminder] = useState(false);
  const [recurringPattern, setRecurringPattern] = useState('');
  const [recurringEndDate, setRecurringEndDate] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [chosenLocation, setChosenLocation] = useState<{ boardId: string; columnId: string }>();
  const [dueDate, setDueDate] = useState<Date | null>(null);

  const { data: boards = [] } = useQuery<BoardOption[]>({
    queryKey: ['boards', currentSpace],
    queryFn: async () => {
      const { data, error } = await api.api.boards.get({ query: { space: currentSpace } });
      if (error) throw new Error('Failed to fetch boards');
      return data as unknown as BoardOption[];
    },
    enabled: !columns
  });

  const savedColumnId = task?.columnId || defaultColumnId;
  const savedBoard = boards.find((board) =>
    board.columns.some((column) => column.id === savedColumnId)
  );
  const boardId = chosenLocation?.boardId ?? savedBoard?.id ?? '';
  const boardColumns = columns ?? boards.find((board) => board.id === boardId)?.columns ?? [];
  const columnId = chosenLocation?.columnId ?? savedColumnId ?? '';

  const savedReminder = task?.reminderMinutesBefore;
  const customReminder = savedReminder && savedReminder !== HOUR_BEFORE ? savedReminder : '';

  useEffect(() => {
    const source = open ? task : undefined;
    const hasReminder = source?.createReminder || source?.reminderMinutesBefore === HOUR_BEFORE;

    setLabels(source?.labels || []);
    setSubtasks(
      source?.subtasks?.map(({ id, title, completed }) => ({
        id: id || crypto.randomUUID(),
        title,
        completed
      })) ?? (source?.id ? undefined : [])
    );
    setCreateReminder(hasReminder || false);
    setRecurringPattern(source?.recurringPattern || '');
    setRecurringEndDate(source?.recurringEndDate ? toJstDateKey(source.recurringEndDate) : '');
    setDueDate(source?.dueDate ? new Date(source.dueDate) : null);
    setChosenLocation(undefined);
    setShowAdvanced(
      !!(source?.labels?.length || source?.subtasks?.length || source?.recurringPattern)
    );
  }, [open, task]);

  useEffect(() => {
    const [latestBoard] = boards;
    if (!open || !latestBoard || savedColumnId || chosenLocation) return;

    setChosenLocation({
      boardId: latestBoard.id,
      columnId: pickCaptureColumn(latestBoard.columns)?.id ?? ''
    });
  }, [open, boards, savedColumnId, chosenLocation]);

  return (
    <Dialog.Root open={open} onOpenChange={(details) => onOpenChange(details.open)}>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content
            borderColor="border.default"
            w={{ base: '95vw', md: '90vw' }}
            maxW="800px"
            maxH="90vh"
            bg="bg.default"
            overflowY="auto"
          >
            <VStack gap={{ base: '4', md: '6' }} p={{ base: '4', md: '6' }}>
              <VStack gap="1">
                <Dialog.Title>{isEdit ? 'Edit Task' : 'Create New Task'}</Dialog.Title>
                <Dialog.Description>
                  {isEdit
                    ? 'Update the task details below'
                    : 'Fill in the details for your new task'}
                </Dialog.Description>
              </VStack>

              <form
                id="task-form"
                key={open ? task?.id || 'new' : 'closed'}
                onSubmit={onSubmit}
                style={{ width: '100%' }}
              >
                <input type="hidden" name="dueDate" value={dueDate?.toISOString() ?? ''} />
                <input type="hidden" name="labels" value={JSON.stringify(labels)} />
                {subtasks && (
                  <input type="hidden" name="subtasks" value={JSON.stringify(subtasks)} />
                )}
                <input type="hidden" name="recurringPattern" value={recurringPattern} />
                <input
                  type="hidden"
                  name="recurringEndDate"
                  value={recurringPattern ? recurringEndDate : ''}
                />
                <input type="hidden" name="createReminder" value={String(createReminder)} />
                <input
                  type="hidden"
                  name="reminderMinutesBefore"
                  value={createReminder ? HOUR_BEFORE : customReminder}
                />

                <VStack gap="4">
                  <Box w="full">
                    <Text mb="1" fontSize="sm" fontWeight="medium">
                      Title
                    </Text>
                    <Input
                      name="title"
                      defaultValue={task?.title}
                      placeholder="Enter task title"
                      required
                    />
                  </Box>

                  <Box w="full">
                    <Text mb="1" fontSize="sm" fontWeight="medium">
                      Description
                    </Text>
                    <Textarea
                      name="description"
                      defaultValue={task?.description}
                      placeholder="Enter task description"
                      rows={3}
                    />
                  </Box>

                  <Box w="full">
                    <Text mb="1" fontSize="sm" fontWeight="medium">
                      Link
                    </Text>
                    <Input
                      name="link"
                      type="url"
                      defaultValue={task?.link}
                      placeholder="https://example.com"
                    />
                  </Box>

                  <Grid gap="4" w="full" columns={{ base: 1, md: 2 }}>
                    <TaskLocationFields
                      boards={columns ? undefined : boards}
                      columns={boardColumns}
                      boardId={boardId}
                      columnId={columnId}
                      onChange={setChosenLocation}
                    />

                    <Box>
                      <Text mb="2" fontSize="sm" fontWeight="medium">
                        Priority
                      </Text>
                      <RadioButtonGroup.Root
                        name="priority"
                        defaultValue={task?.priority || (isEdit ? undefined : 'medium')}
                      >
                        <RadioButtonGroup.Item value="low" colorPalette="green">
                          <RadioButtonGroup.ItemText>Low</RadioButtonGroup.ItemText>
                          <RadioButtonGroup.ItemControl />
                          <RadioButtonGroup.ItemHiddenInput />
                        </RadioButtonGroup.Item>
                        <RadioButtonGroup.Item value="medium" colorPalette="yellow">
                          <RadioButtonGroup.ItemText>Medium</RadioButtonGroup.ItemText>
                          <RadioButtonGroup.ItemControl />
                          <RadioButtonGroup.ItemHiddenInput />
                        </RadioButtonGroup.Item>
                        <RadioButtonGroup.Item value="high" colorPalette="orange">
                          <RadioButtonGroup.ItemText>High</RadioButtonGroup.ItemText>
                          <RadioButtonGroup.ItemControl />
                          <RadioButtonGroup.ItemHiddenInput />
                        </RadioButtonGroup.Item>
                        <RadioButtonGroup.Item value="urgent" colorPalette="red">
                          <RadioButtonGroup.ItemText>Urgent</RadioButtonGroup.ItemText>
                          <RadioButtonGroup.ItemControl />
                          <RadioButtonGroup.ItemHiddenInput />
                        </RadioButtonGroup.Item>
                      </RadioButtonGroup.Root>
                    </Box>

                    <Box>
                      <HStack justifyContent="space-between" mb="2">
                        <Text fontSize="sm" fontWeight="medium">
                          <Calendar size={14} style={{ display: 'inline', marginRight: '4px' }} />
                          Due Date
                        </Text>
                        {dueDate && (
                          <IconButton
                            type="button"
                            variant="ghost"
                            size="xs"
                            aria-label="Clear due date"
                            onClick={() => setDueDate(null)}
                          >
                            <XCircle width="14" height="14" />
                          </IconButton>
                        )}
                      </HStack>
                      <QuickDateTimePicker value={dueDate} onChange={setDueDate} size="md" />
                    </Box>

                    <Box>
                      <HStack gap="2">
                        <Checkbox
                          checked={createReminder}
                          onCheckedChange={(details) => setCreateReminder(details.checked === true)}
                        />
                        <Text fontSize="sm">
                          <Bell size={14} style={{ display: 'inline', marginRight: '4px' }} />
                          Remind 1hr before
                        </Text>
                      </HStack>
                    </Box>
                  </Grid>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAdvanced(!showAdvanced)}
                  >
                    {showAdvanced ? 'Hide' : 'Show'} Advanced Options
                  </Button>

                  {showAdvanced && (
                    <TaskAdvancedFields
                      recurringPattern={recurringPattern}
                      onRecurringPatternChange={setRecurringPattern}
                      recurringEndDate={recurringEndDate}
                      onRecurringEndDateChange={setRecurringEndDate}
                      labels={labels}
                      onLabelsChange={setLabels}
                      subtasks={subtasks}
                      onSubtasksChange={setSubtasks}
                    />
                  )}
                </VStack>
              </form>

              {isEdit && task && (
                <Box w="full">
                  <NotesSection taskId={task.id} taskTitle={task.title} />
                </Box>
              )}

              <Box borderColor="border.default" borderTopWidth="1px" w="full" mt="6" pt="4">
                <HStack gap="3" justifyContent="flex-end" width="full">
                  <Dialog.CloseTrigger asChild>
                    <Button variant="ghost" type="button">
                      Cancel
                    </Button>
                  </Dialog.CloseTrigger>
                  <Button type="submit" variant="solid" form="task-form" size="md">
                    {isEdit ? (
                      <>
                        <Save size={16} />
                        Update Task
                      </>
                    ) : (
                      <>
                        <Plus size={16} />
                        Create Task
                      </>
                    )}
                  </Button>
                </HStack>
              </Box>
            </VStack>

            <Dialog.CloseTrigger asChild position="absolute" top="2" right="2">
              <IconButton aria-label="Close Dialog" variant="ghost" size="sm">
                <X />
              </IconButton>
            </Dialog.CloseTrigger>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

export default TaskDialog;
