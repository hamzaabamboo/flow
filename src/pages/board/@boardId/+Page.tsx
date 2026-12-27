import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { navigate } from 'vike/client/router';
import { usePageContext } from 'vike-react/usePageContext';
import { ArrowLeft, MoreVertical, FileText, Sparkles, Edit } from 'lucide-react';
import { KanbanBoard } from '../../../components/Board/KanbanBoard';
import { useLinkedTask } from '../../../components/Board/useLinkedTask';
import { IconButton } from '../../../components/ui/icon-button';
import { Text } from '../../../components/ui/text';
import { Menu } from '../../../components/ui/menu';
import { PageHeader } from '../../../components/ui/page-header';
import { Spinner } from '../../../components/ui/spinner';
import { Button } from '../../../components/ui/button';
import type { BoardWithColumns, Task } from '../../../shared/types/board';
import { useToaster } from '../../../contexts/ToasterContext';
import { Box, Flex, HStack, VStack } from 'styled-system/jsx';
import { AutoOrganizeDialog } from '../../../components/AutoOrganize/AutoOrganizeDialog';
import { BoardDialog } from '../../../components/Board/BoardDialog';
import {
  useAutoOrganize,
  useApplyAutoOrganize
} from '../../../components/AutoOrganize/useAutoOrganize';
import type { AutoOrganizeSuggestion } from '../../../shared/types/autoOrganize';
import { api } from '../../../api/client';

export default function BoardPage() {
  const pageContext = usePageContext();
  const boardId = pageContext.routeParams.boardId;
  const { toast } = useToaster();

  const [isAutoOrganizeDialogOpen, setIsAutoOrganizeDialogOpen] = useState(false);
  const [isEditBoardDialogOpen, setIsEditBoardDialogOpen] = useState(false);
  const [autoOrganizeSuggestions, setAutoOrganizeSuggestions] = useState<AutoOrganizeSuggestion[]>(
    []
  );
  const [autoOrganizeSummary, setAutoOrganizeSummary] = useState<string>('');
  const [totalTasksAnalyzed, setTotalTasksAnalyzed] = useState<number>(0);

  const autoOrganizeMutation = useAutoOrganize();
  const applyAutoOrganizeMutation = useApplyAutoOrganize();

  const {
    data: board,
    isLoading: boardLoading,
    isError: boardFailed,
    refetch: refetchBoard
  } = useQuery<BoardWithColumns | null>({
    queryKey: ['board', boardId],
    queryFn: async () => {
      const { data, error } = await api.api.boards({ boardId }).get();
      if (Number(error?.status) === 404) return null;
      if (error) throw new Error('Failed to fetch board');
      return data as unknown as BoardWithColumns;
    }
  });

  const {
    data: tasks,
    isLoading: tasksLoading,
    refetch: refetchTasks
  } = useQuery<Task[]>({
    queryKey: ['tasks', boardId],
    queryFn: async () => {
      const response = await fetch(`/api/tasks?boardId=${boardId}&sortBy=createdAt&sortOrder=asc`, {
        credentials: 'include'
      });
      if (!response.ok) throw new Error('Failed to fetch tasks');
      return response.json();
    }
  });

  const { linkedTaskId, forgetLinkedTask } = useLinkedTask(boardId, tasks);
  const isLoading = boardLoading || tasksLoading;
  const hasFailed = !isLoading && ((boardFailed && !board) || (board && !tasks));
  const isMissing = !isLoading && !hasFailed && !board;

  const handleCopySummary = async (columnId?: string) => {
    try {
      const boardApi = api.api.boards({ boardId });
      if (!boardApi) throw new Error('Board API not found');

      const { data, error } = columnId
        ? await boardApi.summary.get({ query: { columnId } })
        : await boardApi.summary.get();
      if (error) throw new Error('Failed to fetch summary');

      await navigator.clipboard.writeText(data.summary || '');
      toast?.('Summary copied to clipboard!', { type: 'success' });
    } catch (error) {
      console.error('Failed to copy summary:', error);
      toast?.('Failed to copy summary', { type: 'error' });
    }
  };

  const handleAutoOrganize = async () => {
    if (!board) return;
    try {
      const result = await autoOrganizeMutation.mutateAsync({
        space: board.space,
        boardId
      });

      setAutoOrganizeSuggestions(result.suggestions);
      setAutoOrganizeSummary(result.summary);
      setTotalTasksAnalyzed(result.totalTasksAnalyzed);
      setIsAutoOrganizeDialogOpen(true);
    } catch (error) {
      console.error('Auto organize error:', error);
      toast?.((error as Error).message, { type: 'error' });
    }
  };

  const handleApplyAutoOrganize = async (suggestions: AutoOrganizeSuggestion[]) => {
    try {
      const result = await applyAutoOrganizeMutation.mutateAsync(suggestions);

      setIsAutoOrganizeDialogOpen(false);

      toast?.(
        `Successfully organized ${result.applied} tasks${result.failed > 0 ? `. ${result.failed} changes failed.` : ''}`,
        { type: 'success' }
      );
    } catch (error) {
      console.error('Apply auto organize error:', error);
      toast?.('Failed to apply changes. Please try again.', { type: 'error' });
    }
  };

  const spaceLabel = board?.space === 'work' ? 'Work' : 'Personal';

  return (
    <Flex
      gap={{ base: '2', md: '4' }}
      flexDirection="column"
      minW="0"
      h={{
        base: 'auto',
        md: 'calc(100dvh - var(--top-bar-height) - var(--bottom-bar-height) - 24px)',
        lg: 'calc(100dvh - var(--top-bar-height) - 48px)'
      }}
      mb={{ md: 'calc(-1 * var(--message-room))' }}
    >
      <PageHeader
        title={isMissing ? 'Board not found' : (board?.name ?? 'Board')}
        description={board && [spaceLabel, board.description].filter(Boolean).join(' · ')}
        leading={
          <IconButton
            variant="ghost"
            size="sm"
            onClick={() => void navigate('/boards')}
            aria-label="Back to boards"
            minW={{ base: '11', md: '9' }}
            h={{ base: '11', md: '9' }}
          >
            <ArrowLeft />
          </IconButton>
        }
        actions={
          board && (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void handleAutoOrganize()}
                loading={autoOrganizeMutation.isPending}
                aria-label="Auto organize"
                minW={{ base: '11', md: '9' }}
                h={{ base: '11', md: '9' }}
              >
                <Sparkles width="16" height="16" />
                <Box as="span" hideBelow="sm">
                  Auto organize
                </Box>
              </Button>
              <Menu.Root>
                <Menu.Trigger asChild>
                  <IconButton
                    variant="ghost"
                    size="sm"
                    aria-label="Board options"
                    minW={{ base: '11', md: '9' }}
                    h={{ base: '11', md: '9' }}
                  >
                    <MoreVertical />
                  </IconButton>
                </Menu.Trigger>
                <Menu.Positioner>
                  <Menu.Content>
                    <Menu.ItemGroup>
                      <Menu.Item value="edit-board" onClick={() => setIsEditBoardDialogOpen(true)}>
                        <HStack gap="2">
                          <Edit width="16" height="16" />
                          Edit Board
                        </HStack>
                      </Menu.Item>
                      <Menu.Item
                        value="copy-board-summary"
                        onClick={() => void handleCopySummary()}
                      >
                        <HStack gap="2">
                          <FileText width="16" height="16" />
                          Copy Board Summary
                        </HStack>
                      </Menu.Item>
                    </Menu.ItemGroup>
                  </Menu.Content>
                </Menu.Positioner>
              </Menu.Root>
            </>
          )
        }
      />

      {isLoading && (
        <HStack gap="3" justifyContent="center" py="16">
          <Spinner size="sm" />
          <Text color="fg.muted">Loading board...</Text>
        </HStack>
      )}

      {hasFailed && (
        <VStack gap="3" py="16">
          <Text>Could not load this board</Text>
          <Button
            variant="outline"
            onClick={() => {
              void refetchBoard();
              void refetchTasks();
            }}
          >
            Try again
          </Button>
        </VStack>
      )}

      {isMissing && (
        <VStack gap="3" py="16">
          <Text color="fg.muted">This board was deleted or the address is wrong.</Text>
          <Button variant="outline" onClick={() => void navigate('/boards')}>
            Back to Boards
          </Button>
        </VStack>
      )}

      {!isLoading && board && tasks && (
        <KanbanBoard
          board={board}
          tasks={tasks}
          onCopySummary={(columnId: string) => void handleCopySummary(columnId)}
          linkedTaskId={linkedTaskId}
          onLinkedTaskOpened={forgetLinkedTask}
        />
      )}

      {/* Auto Organize Dialog */}
      <AutoOrganizeDialog
        open={isAutoOrganizeDialogOpen}
        onOpenChange={setIsAutoOrganizeDialogOpen}
        suggestions={autoOrganizeSuggestions}
        onApply={handleApplyAutoOrganize}
        isApplying={applyAutoOrganizeMutation.isPending}
        summary={autoOrganizeSummary}
        totalTasksAnalyzed={totalTasksAnalyzed}
      />

      {/* Edit Board Dialog */}
      {board && (
        <BoardDialog
          open={isEditBoardDialogOpen}
          onOpenChange={setIsEditBoardDialogOpen}
          board={board}
        />
      )}
    </Flex>
  );
}
