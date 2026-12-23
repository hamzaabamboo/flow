import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { navigate } from 'vike/client/router';
import { usePageContext } from 'vike-react/usePageContext';
import { ArrowLeft, MoreVertical, FileText, Sparkles, Edit } from 'lucide-react';
import { KanbanBoard } from '../../../components/Board/KanbanBoard';
import { IconButton } from '../../../components/ui/icon-button';
import { Text } from '../../../components/ui/text';
import { Heading } from '../../../components/ui/heading';
import { Badge } from '../../../components/ui/badge';
import { Menu } from '../../../components/ui/menu';
import { Spinner } from '../../../components/ui/spinner';
import { Button } from '../../../components/ui/button';
import type { BoardWithColumns, Task } from '../../../shared/types/board';
import { useToaster } from '../../../contexts/ToasterContext';
import { Box, HStack, VStack } from 'styled-system/jsx';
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

  if (boardLoading || tasksLoading) {
    return (
      <VStack gap="3" justifyContent="center" alignItems="center" minH="50vh" p="8">
        <Spinner size="lg" />
        <Text color="fg.muted">Loading board...</Text>
      </VStack>
    );
  }

  if ((boardFailed && !board) || (board && !tasks)) {
    return (
      <Box p="8">
        <Text>Could not load this board</Text>
        <Button
          onClick={() => {
            void refetchBoard();
            void refetchTasks();
          }}
          mt="4"
        >
          Try again
        </Button>
      </Box>
    );
  }

  if (!board || !tasks) {
    return (
      <Box p="8">
        <Text>Board not found</Text>
        <Button onClick={() => void navigate('/boards')} mt="4">
          Back to Boards
        </Button>
      </Box>
    );
  }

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
      toast?.('Failed to generate suggestions. Please try again.', { type: 'error' });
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

  return (
    <Box
      display="flex"
      flexDirection="column"
      height={{ base: 'auto', md: 'calc(100vh - 128px)' }}
      minH={{ base: 'calc(100vh - 64px)', md: 'auto' }}
    >
      {/* Header */}
      <HStack
        gap="2"
        justifyContent="space-between"
        alignItems="center"
        borderColor="border.default"
        borderBottomWidth="1px"
        p={{ base: '3', md: '6' }}
        flexWrap="wrap"
      >
        <HStack gap={{ base: '2', md: '4' }} flexWrap="wrap">
          <IconButton
            variant="ghost"
            onClick={() => void navigate('/boards')}
            aria-label="Back to boards"
            size={{ base: 'sm', md: 'md' }}
          >
            <ArrowLeft />
          </IconButton>
          <Heading size={{ base: 'xl', md: '2xl' }}>{board.name}</Heading>
          <Badge colorPalette={board.space === 'work' ? 'blue' : 'purple'}>{board.space}</Badge>
        </HStack>
        <HStack gap="2">
          <Button
            variant="outline"
            size={{ base: 'xs', sm: 'sm' }}
            onClick={() => void handleAutoOrganize()}
            loading={autoOrganizeMutation.isPending}
            aria-label="Auto Organize"
          >
            <Sparkles width="16" height="16" />
            <Box display={{ base: 'none', sm: 'block' }}>Auto Organize</Box>
          </Button>
          <Menu.Root>
            <Menu.Trigger asChild>
              <IconButton variant="ghost" aria-label="Board options">
                <MoreVertical />
              </IconButton>
            </Menu.Trigger>
            <Menu.Positioner>
              <Menu.Content>
                <Menu.ItemGroup>
                  <Menu.Item
                    value="edit-board"
                    asChild
                    onClick={() => setIsEditBoardDialogOpen(true)}
                  >
                    <HStack gap="2">
                      <Edit width="16" height="16" />
                      Edit Board
                    </HStack>
                  </Menu.Item>
                  <Menu.Item
                    value="copy-board-summary"
                    asChild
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
        </HStack>
      </HStack>

      {/* Kanban Board Component */}
      <KanbanBoard
        board={board}
        tasks={tasks}
        onCopySummary={(columnId: string) => void handleCopySummary(columnId)}
      />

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
      <BoardDialog
        open={isEditBoardDialogOpen}
        onOpenChange={setIsEditBoardDialogOpen}
        board={board}
      />
    </Box>
  );
}
