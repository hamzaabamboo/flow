import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { Task } from '../../shared/types';
import { useSpace } from '../../contexts/SpaceContext';
import { useToaster } from '../../contexts/ToasterContext';
import { TaskDialog } from '../../components/Board/TaskDialog';
import {
  pickTaskChanges,
  readTaskForm,
  type TaskFormValues
} from '../../components/Board/taskForm';
import { planCarryOver } from '../../components/Agenda/agendaEvents';
import { TaskItem } from '../../components/Agenda/TaskItem';
import { useAgendaMutations } from '../../components/Agenda/useAgendaMutations';
import { MoveTaskDialog } from '../../components/MoveTaskDialog';
import { FilterSelect } from '../../components/Tasks/FilterSelect';
import { TaskBoardGroup } from '../../components/Tasks/TaskBoardGroup';
import { TaskSummary } from '../../components/Tasks/TaskSummary';
import {
  groupByBoard,
  listTasks,
  summarizeTasks,
  toEvent,
  type ListedTask
} from '../../components/Tasks/taskList';
import { useNow } from '../../components/Board/useNow';
import { openQuickAdd } from '../../components/QuickAdd/openQuickAdd';
import { useQueryState } from '../../hooks/useQueryState';
import { useTaskActions } from '../../hooks/useTaskActions';
import { useDialogs } from '../../utils/useDialogs';
import { Button } from '../../components/ui/button';
import { Text } from '../../components/ui/text';
import { PageHeader } from '../../components/ui/page-header';
import * as Card from '../../components/ui/styled/card';
import { Box, Flex, VStack, HStack, Grid } from 'styled-system/jsx';
import { Input } from '~/components/ui/input';
import { Spinner } from '~/components/ui/spinner';
import { refreshTaskViews } from '~/shared/queryKeys';
import { isTaskCompleted } from '~/shared/utils/taskCompletion';

const PAGE_SIZE = 50;

const PRIORITY_OPTIONS = [
  { label: 'All Priorities', value: 'all' },
  { label: 'Urgent', value: 'urgent' },
  { label: 'High', value: 'high' },
  { label: 'Medium', value: 'medium' },
  { label: 'Low', value: 'low' }
];

const STATUS_OPTIONS = [
  { label: 'All', value: 'all' },
  { label: 'Active', value: 'active' },
  { label: 'Done', value: 'completed' }
];

const VIEWS = [
  { mode: 'list', label: 'List' },
  { mode: 'kanban', label: 'Boards' }
] as const;

type TaskUpdate = Partial<TaskFormValues> & { completed?: boolean; instanceDate?: string };

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) throw new Error(`Failed to load ${url}`);
  return response.json();
}

async function readError(response: Response, fallback: string) {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return new Error(body?.error ?? fallback);
}

export default function TasksPage() {
  const { currentSpace, toggleSpace } = useSpace();
  const otherSpace = currentSpace === 'work' ? 'personal' : 'work';
  const { toast } = useToaster();
  const { confirm } = useDialogs();
  const queryClient = useQueryClient();

  const [searchTerm, setSearchTerm] = useQueryState<string>('search', '');
  const [filterPriority, setFilterPriority] = useQueryState<string>('priority', 'all');
  const [filterStatus, setFilterStatus] = useQueryState<string>('status', 'all');
  const [filterBoard, setFilterBoard] = useQueryState<string>('board', 'all');
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list');
  const now = useNow();
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [editingTask, setEditingTask] = useState<ListedTask | null>(null);
  const [isTaskDialogOpen, setIsTaskDialogOpen] = useState(false);

  const openEditDialog = (task: ListedTask) => {
    setEditingTask(task);
    setIsTaskDialogOpen(true);
  };

  const { moveTasks } = useAgendaMutations();
  const taskActions = useTaskActions({ onTaskEdit: (task) => openEditDialog(task as ListedTask) });

  const {
    data: allTasks = [],
    isLoading,
    isError,
    refetch
  } = useQuery({
    queryKey: ['allTasks', currentSpace],
    queryFn: () => getJson<ListedTask[]>(`/api/tasks?space=${currentSpace}`)
  });

  const { data: otherSpaceTasks = [] } = useQuery({
    queryKey: ['allTasks', otherSpace],
    queryFn: () => getJson<ListedTask[]>(`/api/tasks?space=${otherSpace}`),
    enabled: searchTerm.trim().length > 1
  });

  const { data: boards = [], isLoadingError: boardsFailed } = useQuery({
    queryKey: ['boards', currentSpace],
    queryFn: () => getJson<Array<{ id: string; name: string }>>(`/api/boards?space=${currentSpace}`)
  });

  const showError = (error: Error) => toast?.(error.message, { type: 'error' });

  const updateTaskMutation = useMutation({
    mutationFn: async ({ taskId, updates }: { taskId: string; updates: TaskUpdate }) => {
      const response = await fetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(updates)
      });
      if (!response.ok) throw await readError(response, 'Failed to update task');
      return response.json();
    },
    onSuccess: () => {
      void refreshTaskViews(queryClient);
      setIsTaskDialogOpen(false);
    },
    onError: showError
  });

  const bulkCompleteMutation = useMutation({
    mutationFn: async (taskIds: string[]) => {
      const response = await fetch('/api/tasks/bulk-complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ taskIds, completed: true })
      });
      if (!response.ok) throw new Error('Failed to mark hobby tasks as done');
      return response.json() as Promise<{ updated: unknown[] }>;
    },
    onSuccess: ({ updated }) => {
      void refreshTaskViews(queryClient);
      toast?.(`Marked ${updated.length} hobby tasks as done`, { type: 'success' });
    },
    onError: showError
  });

  const boardId = boards.some((board) => board.id === filterBoard) ? filterBoard : 'all';
  const filters = { search: searchTerm, priority: filterPriority, status: filterStatus, boardId };
  const filteredTasks = listTasks(allTasks, filters);
  const otherSpaceMatches = searchTerm.trim()
    ? listTasks(otherSpaceTasks, { ...filters, boardId: 'all' }).length
    : 0;
  const summary = summarizeTasks(filteredTasks);
  const visibleTasks = filteredTasks.slice(0, visibleCount);

  const activeHobbyTasks = allTasks.filter(
    (task) => task.labels?.includes('hobby') && !isTaskCompleted(task)
  );

  const handleMarkAllHobbyAsDone = async () => {
    const confirmed = await confirm({
      title: 'Mark hobby tasks as done',
      description: `Mark ${activeHobbyTasks.length} hobby task(s) as done?`,
      confirmText: 'Mark as done'
    });
    if (confirmed) bulkCompleteMutation.mutate(activeHobbyTasks.map((task) => task.id));
  };

  const handleTaskSubmit = (e: React.FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    if (!editingTask) return;
    updateTaskMutation.mutate({
      taskId: editingTask.id,
      updates: pickTaskChanges(readTaskForm(e.currentTarget), editingTask)
    });
  };

  return (
    <VStack gap="4" alignItems="stretch" maxW="1180px">
      <PageHeader title="Tasks" description={`Every task on your ${currentSpace} boards`} />

      {isLoading ? (
        <HStack gap="3" justifyContent="center" py="16">
          <Spinner size="sm" />
          <Text color="fg.muted">Loading tasks...</Text>
        </HStack>
      ) : isError && allTasks.length === 0 ? (
        <VStack gap="3" py="16">
          <Text>Could not load your tasks</Text>
          <Button variant="outline" onClick={() => void refetch()}>
            Try again
          </Button>
        </VStack>
      ) : (
        <>
          <TaskSummary summary={summary} />

          <Flex gap="2" alignItems="center" flexWrap="wrap">
            <Input
              placeholder="Search..."
              aria-label="Search tasks"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              flex="1 1 200px"
              minW="0"
              h={{ base: '11', md: '9' }}
              fontSize={{ base: 'md', md: 'sm' }}
            />
            <Grid gap="2" w={{ base: 'full', md: '420px' }} columns={3}>
              <FilterSelect
                placeholder="Priority"
                options={PRIORITY_OPTIONS}
                value={filterPriority}
                onChange={setFilterPriority}
              />
              <FilterSelect
                placeholder="Status"
                options={STATUS_OPTIONS}
                value={filterStatus}
                onChange={setFilterStatus}
              />
              <FilterSelect
                placeholder="Board"
                options={[
                  { label: boardsFailed ? 'Boards not loaded' : 'All Boards', value: 'all' },
                  ...boards.map((board) => ({ label: board.name, value: board.id }))
                ]}
                value={boardId}
                onChange={setFilterBoard}
              />
            </Grid>
            <HStack role="group" aria-label="View" gap="1">
              {VIEWS.map(({ mode, label }) => (
                <Button
                  key={mode}
                  variant="ghost"
                  size="sm"
                  aria-pressed={viewMode === mode}
                  onClick={() => setViewMode(mode)}
                  h={{ base: '11', md: '9' }}
                  color="fg.muted"
                  css={{ '&[aria-pressed=true]': { color: 'fg.default', bg: 'bg.muted' } }}
                >
                  {label}
                </Button>
              ))}
            </HStack>
            {activeHobbyTasks.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleMarkAllHobbyAsDone()}
                loading={bulkCompleteMutation.isPending}
                h={{ base: '11', md: '9' }}
              >
                Mark all hobby as done ({activeHobbyTasks.length})
              </Button>
            )}
          </Flex>

          {otherSpaceMatches > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={toggleSpace}
              alignSelf="flex-start"
              h={{ base: '11', md: '9' }}
            >
              {otherSpaceMatches} more in your {otherSpace} space
            </Button>
          )}

          {filteredTasks.length === 0 ? (
            <Card.Root alignItems="center" gap="3" p="8">
              <Text color="fg.muted">
                {allTasks.length === 0
                  ? `No tasks in your ${currentSpace} space yet.`
                  : 'No tasks found matching your filters.'}
              </Text>
              {allTasks.length === 0 && (
                <Button variant="outline" onClick={() => openQuickAdd()}>
                  Add task
                </Button>
              )}
            </Card.Root>
          ) : viewMode === 'list' ? (
            <Card.Root as="section" aria-label="Task list" overflow="visible">
              {visibleTasks.map((task) => (
                <TaskItem
                  key={task.id}
                  event={toEvent(task)}
                  onToggleComplete={() =>
                    updateTaskMutation.mutate({
                      taskId: task.id,
                      updates: {
                        completed: !isTaskCompleted(task),
                        instanceDate: task.instanceDate
                      }
                    })
                  }
                  onTaskClick={() => taskActions.handleEdit(task)}
                  onDuplicate={() => taskActions.handleDuplicate(task)}
                  onDelete={() => taskActions.handleDelete(task)}
                  onMove={() => taskActions.handleMove(task)}
                  onCarryOver={(dateKey) =>
                    moveTasks.mutate(planCarryOver([toEvent(task)], dateKey))
                  }
                  extraActions={taskActions.extraActions}
                />
              ))}
              {filteredTasks.length > visibleTasks.length && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setVisibleCount(visibleCount + PAGE_SIZE)}
                  w="full"
                  h={{ base: '11', md: '9' }}
                >
                  Show more ({filteredTasks.length - visibleTasks.length} left)
                </Button>
              )}
            </Card.Root>
          ) : (
            <Box
              display="grid"
              gap="3"
              gridTemplateColumns="repeat(auto-fill, minmax(min(100%, 280px), 1fr))"
              alignItems="start"
            >
              {groupByBoard(filteredTasks).map((group) => (
                <TaskBoardGroup
                  key={group.boardId}
                  name={group.name}
                  tasks={group.tasks}
                  now={now}
                  onTaskClick={openEditDialog}
                />
              ))}
            </Box>
          )}
        </>
      )}

      <MoveTaskDialog
        open={taskActions.isMoveDialogOpen}
        onOpenChange={taskActions.setIsMoveDialogOpen}
        task={taskActions.taskToMove}
        onMove={(taskId, columnId) => taskActions.moveTaskMutation.mutate({ taskId, columnId })}
        isMoving={taskActions.isMoving}
      />
      <TaskDialog
        open={isTaskDialogOpen}
        onOpenChange={setIsTaskDialogOpen}
        task={editingTask as Task | null}
        onSubmit={handleTaskSubmit}
        mode="edit"
        isSaving={updateTaskMutation.isPending}
      />
    </VStack>
  );
}
