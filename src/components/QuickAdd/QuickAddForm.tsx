import { useRef, useState, type FormEvent, type RefObject } from 'react';
import { Sparkles } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Box, Grid, HStack, VStack } from 'styled-system/jsx';
import { api } from '../../api/client';
import { useSpace } from '../../contexts/SpaceContext';
import { useToaster } from '../../contexts/ToasterContext';
import type { BoardWithColumns, Task } from '../../shared/types';
import { pickCaptureColumn, sortColumns } from '../../shared/utils/captureColumn';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Text } from '../ui/text';
import { DueField } from './DueField';
import { chooseDue, describeDueValue, dueOn, readDue, toDueDate } from './dueChoices';
import { FillError, fillFromText, NOT_READ } from './fillFromText';
import { refreshAfterCapture } from './refreshAfterCapture';
import { SelectField } from './SelectField';

const TITLE_LIMIT = 500;
const PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
const NOT_SAVED = 'The task was not saved. Check your connection and try again.';

type Extras = Pick<Task, 'description' | 'labels' | 'link'>;

const describeExtras = ({ description, labels, link }: Extras) =>
  [
    description && `note “${description}”`,
    link && `link ${link}`,
    labels?.length && `labels ${labels.join(', ')}`
  ]
    .filter(Boolean)
    .join(' · ');

interface QuickAddFormProps {
  titleRef: RefObject<HTMLInputElement | null>;
  dueDay?: string;
  onClose: () => void;
  onMoreOptions: (draft: Task) => void;
}

export function QuickAddForm({ titleRef, dueDay, onClose, onMoreOptions }: QuickAddFormProps) {
  const { currentSpace } = useSpace();
  const { toast } = useToaster();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState(() => (dueDay ? dueOn(dueDay) : chooseDue('tomorrow')));
  const [chosenColumnId, setChosenColumnId] = useState('');
  const [priority, setPriority] = useState('');
  const [extras, setExtras] = useState<Extras>({});
  const [busy, setBusy] = useState<'saving' | 'filling' | null>(null);
  const [problem, setProblem] = useState('');
  const isSubmitting = useRef(false);

  const {
    data: boards = [],
    isPending: boardsLoading,
    isLoadingError: boardsFailed
  } = useQuery<BoardWithColumns[]>({
    queryKey: ['boards', currentSpace],
    queryFn: async () => {
      const { data, error } = await api.api.boards.get({ query: { space: currentSpace } });
      if (error) throw new Error('Failed to fetch boards');
      return data as unknown as BoardWithColumns[];
    }
  });

  const defaultColumnId = pickCaptureColumn(boards[0]?.columns ?? [])?.id ?? '';
  const columnId = chosenColumnId || defaultColumnId;
  const noBoards = boardsFailed
    ? 'Boards could not be loaded'
    : boardsLoading
      ? 'Loading boards...'
      : 'No board yet';
  const text = title.trim();
  const filledExtras = describeExtras(extras);

  const values = {
    ...extras,
    title: text,
    priority: (priority || undefined) as Task['priority'],
    columnId: columnId || undefined
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!text || busy || isSubmitting.current) return;
    isSubmitting.current = true;
    setBusy('saving');
    setProblem('');

    try {
      const { error } = await api.api.tasks.post({
        ...values,
        dueDate: toDueDate(due),
        space: currentSpace
      });
      if (error) {
        setProblem((error.value as { error?: string } | null)?.error ?? NOT_SAVED);
        return;
      }

      const board = boards.find(({ columns }) => columns.some(({ id }) => id === columnId));
      toast?.(`${board ? `Task added to ${board.name}` : 'Task added'}, ${describeDueValue(due)}`, {
        type: 'success'
      });
      void refreshAfterCapture(queryClient);
      onClose();
    } catch {
      setProblem(NOT_SAVED);
    } finally {
      isSubmitting.current = false;
      setBusy(null);
    }
  };

  const handleFill = async () => {
    if (!text || busy) return;
    setBusy('filling');
    setProblem('');

    try {
      const filled = await fillFromText(text, currentSpace);
      const { description, labels, link } = filled;
      setTitle(filled.title ?? text);
      setExtras({
        ...(description && { description }),
        ...(labels?.length && { labels }),
        ...(link && { link })
      });
      if (filled.deadline) setDue(readDue(filled.deadline));
      if (filled.columnId) setChosenColumnId(filled.columnId);
      if (filled.priority) setPriority(filled.priority);
    } catch (error) {
      setProblem(error instanceof FillError ? error.message : NOT_READ);
    } finally {
      setBusy(null);
    }
  };

  const handleMoreOptions = () =>
    onMoreOptions({
      ...values,
      id: '',
      columnId,
      dueDate: toDueDate(due) ?? undefined,
      space: currentSpace,
      subtasks: []
    });

  return (
    <form onSubmit={(e) => void handleSubmit(e)}>
      <Box
        borderColor="border.subtle"
        borderBottomWidth="1px"
        _focusWithin={{ borderColor: 'colorPalette.default' }}
      >
        <Input
          ref={titleRef}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-label="Task title"
          placeholder="What needs to be done?"
          maxLength={TITLE_LIMIT}
          autoComplete="off"
          enterKeyHint="done"
          borderRadius="0"
          borderWidth="0"
          h="14"
          px="4.5"
          fontSize="lg"
          fontWeight="medium"
          _focus={{ boxShadow: 'none' }}
          _focusVisible={{ outline: 'none' }}
        />
      </Box>

      <VStack gap="3" alignItems="stretch" py="3.5" px="4.5">
        <DueField value={due} onChange={setDue} />
        <Grid gap="3" columns={{ base: 1, md: 2 }}>
          <SelectField
            id="quick-add-column"
            label="Board and column"
            value={columnId}
            disabled={boards.length === 0}
            onChange={setChosenColumnId}
          >
            {boards.length === 0 && <option value="">{noBoards}</option>}
            {boards.map((board) => (
              <optgroup key={board.id} label={board.name}>
                {sortColumns(board.columns, board.columnOrder).map((column) => (
                  <option key={column.id} value={column.id}>
                    {board.name} › {column.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </SelectField>
          <SelectField
            id="quick-add-priority"
            label="Priority"
            value={priority}
            onChange={setPriority}
          >
            <option value="">None</option>
            {PRIORITIES.map((level) => (
              <option key={level} value={level}>
                {level[0].toUpperCase() + level.slice(1)}
              </option>
            ))}
          </SelectField>
        </Grid>
        {filledExtras && (
          <Text color="fg.muted" fontSize="xs" lineClamp={3} overflowWrap="anywhere">
            Also filled: {filledExtras}
          </Text>
        )}
        {problem && (
          <Text role="alert" color="red.11" fontSize="sm">
            {problem}
          </Text>
        )}
      </VStack>

      <HStack
        gap="2"
        flexWrap="wrap"
        borderColor="border.subtle"
        borderTopWidth="1px"
        py="3"
        px={{ base: '3', md: '4.5' }}
        bg="bg.canvas"
      >
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => void handleFill()}
          loading={busy === 'filling'}
          disabled={!text || busy !== null}
          title="Read the date, priority, board and link from the title"
          h={{ base: '11', md: '8' }}
        >
          <Sparkles />
          Fill from text
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={handleMoreOptions}
          disabled={busy !== null}
          h={{ base: '11', md: '8' }}
        >
          More options
        </Button>
        <Box display={{ base: 'none', md: 'block' }} flex="1" />
        <HStack gap="2" w={{ base: 'full', md: 'auto' }}>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={onClose}
            h={{ base: '11', md: '8' }}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            size="xs"
            loading={busy === 'saving'}
            disabled={!text || busy !== null}
            flex={{ base: '1', md: 'none' }}
            h={{ base: '11', md: '8' }}
          >
            Add task
            <Box as="span" aria-hidden>
              ↵
            </Box>
          </Button>
        </HStack>
      </HStack>
    </form>
  );
}
