import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { Task } from '../../shared/types';
import { useSpace } from '../../contexts/SpaceContext';
import { useToaster } from '../../contexts/ToasterContext';
import { TaskDialog } from '../../components/Board/TaskDialog';
import { readTaskForm, type TaskFormValues } from '../../components/Board/taskForm';
import { TaskItem } from '../../components/Agenda/TaskItem';
import { MoveTaskDialog } from '../../components/MoveTaskDialog';
import { FilterSelect } from '../../components/Tasks/FilterSelect';
import {
  dueAt,
  groupByBoard,
  listTasks,
  summarizeTasks,
  type ListedTask
} from '../../components/Tasks/taskList';
import { useQueryState } from '../../hooks/useQueryState';
import { useTaskActions } from '../../hooks/useTaskActions';
import { useDialogs } from '../../utils/useDialogs';
import { Button } from '../../components/ui/button';
import { Text } from '../../components/ui/text';
import { Heading } from '../../components/ui/heading';
import { Badge } from '../../components/ui/badge';
import { Box, VStack, HStack, Grid } from 'styled-system/jsx';
import { Input } from '~/components/ui/input';
import type { CalendarEvent } from '~/shared/types/calendar';
import { Spinner } from '~/components/ui/spinner';
import { PriorityBadge } from '~/components/PriorityBadge';
import { refreshTaskViews } from '~/shared/queryKeys';
import { isTaskCompleted } from '~/shared/utils/taskCompletion';

const PAGE_SIZE = 100;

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
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [editingTask, setEditingTask] = useState<ListedTask | null>(null);
  const [isTaskDialogOpen, setIsTaskDialogOpen] = useState(false);

  const openEditDialog = (task: ListedTask) => {
    setEditingTask(task);
    setIsTaskDialogOpen(true);
  };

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

  const { data: boards = [] } = useQuery({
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
    updateTaskMutation.mutate({ taskId: editingTask.id, updates: readTaskForm(e.currentTarget) });
  };

  if (isLoading) {
    return (
      <VStack gap="3" justifyContent="center" alignItems="center" minH="60vh" p="8">
        <Spinner size="lg" />
        <Text color="fg.muted">Loading tasks...</Text>
      </VStack>
    );
  }

  if (isError && allTasks.length === 0) {
    return (
      <VStack gap="3" justifyContent="center" alignItems="center" minH="60vh" p="8">
        <Text>Could not load your tasks</Text>
        <Button onClick={() => void refetch()}>Try again</Button>
      </VStack>
    );
  }

  return (
    <>
      <MoveTaskDialog
        open={taskActions.isMoveDialogOpen}
        onOpenChange={taskActions.setIsMoveDialogOpen}
        task={taskActions.taskToMove}
        onMove={(taskId, columnId) => taskActions.moveTaskMutation.mutate({ taskId, columnId })}
        isMoving={taskActions.isMoving}
      />

      <Box data-space={currentSpace} p={{ base: '2', md: '4' }}>
        <VStack gap="6" justifyContent="flex-start" alignItems="stretch" w="full">
          <VStack gap="1" alignItems="start">
            <Heading size="2xl">Tasks</Heading>
            <Text color="fg.muted">Comprehensive view of all your tasks across all boards</Text>
          </VStack>

          <Grid gap="4" w="full" columns={{ base: 2, sm: 3, md: 5 }}>
            <Box borderRadius="lg" p="4" bg="bg.muted">
              <VStack gap="1" justifyContent="flex-start">
                <Text color="fg.muted" fontSize="sm">
                  Total Tasks
                </Text>
                <Text fontSize="2xl" fontWeight="bold">
                  {summary.total}
                </Text>
              </VStack>
            </Box>
            <Box borderRadius="lg" p="4" bg="bg.muted">
              <VStack gap="1" justifyContent="flex-start">
                <Text color="fg.muted" fontSize="sm">
                  Completed
                </Text>
                <Text color="green.default" fontSize="2xl" fontWeight="bold">
                  {summary.completed}
                </Text>
              </VStack>
            </Box>
            <Box borderRadius="lg" p="4" bg="bg.muted">
              <VStack gap="1" justifyContent="flex-start">
                <Text color="fg.muted" fontSize="sm">
                  Urgent
                </Text>
                <Text color="red.default" fontSize="2xl" fontWeight="bold">
                  {summary.urgent}
                </Text>
              </VStack>
            </Box>
            <Box borderRadius="lg" p="4" bg="bg.muted">
              <VStack gap="1" justifyContent="flex-start">
                <Text color="fg.muted" fontSize="sm">
                  Due Today
                </Text>
                <Text color="yellow.default" fontSize="2xl" fontWeight="bold">
                  {summary.dueToday}
                </Text>
              </VStack>
            </Box>
            <Box borderRadius="lg" p="4" bg="bg.muted">
              <VStack gap="1" justifyContent="flex-start">
                <Text color="fg.muted" fontSize="sm">
                  Overdue
                </Text>
                <Text color="red.default" fontSize="2xl" fontWeight="bold">
                  {summary.overdue}
                </Text>
              </VStack>
            </Box>
          </Grid>

          <Box borderRadius="lg" w="full" p={{ base: '3', md: '4' }} bg="bg.muted">
            <HStack gap="2" alignItems="center" flexWrap="wrap">
              <Input
                placeholder="Search..."
                aria-label="Search tasks"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                flex="1"
                minW="120px"
              />

              <HStack gap="2" flexWrap="wrap">
                <HStack flexWrap="nowrap">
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
                      { label: 'All Boards', value: 'all' },
                      ...boards.map((board) => ({ label: board.name, value: board.id }))
                    ]}
                    value={boardId}
                    onChange={setFilterBoard}
                  />
                </HStack>

                <HStack gap="1">
                  <Button
                    variant={viewMode === 'list' ? 'solid' : 'outline'}
                    onClick={() => setViewMode('list')}
                    size="sm"
                  >
                    List
                  </Button>
                  <Button
                    variant={viewMode === 'kanban' ? 'solid' : 'outline'}
                    onClick={() => setViewMode('kanban')}
                    size="sm"
                  >
                    Boards
                  </Button>
                </HStack>

                {activeHobbyTasks.length > 0 && (
                  <Button
                    variant="solid"
                    colorPalette="green"
                    onClick={() => void handleMarkAllHobbyAsDone()}
                    size="sm"
                    loading={bulkCompleteMutation.isPending}
                  >
                    Mark all hobby as done ({activeHobbyTasks.length})
                  </Button>
                )}
              </HStack>
            </HStack>
          </Box>

          {otherSpaceMatches > 0 && (
            <Button variant="outline" size="sm" onClick={toggleSpace} alignSelf="flex-start">
              {otherSpaceMatches} more in your {otherSpace} space
            </Button>
          )}

          {viewMode === 'list' ? (
            <VStack gap="2" justifyContent="flex-start" w="full">
              {visibleTasks.map((task) => (
                <TaskItem
                  key={task.id}
                  event={{ ...task, type: 'task', dueDate: dueAt(task) } as CalendarEvent}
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
                  extraBadges={
                    <>
                      <Badge size="sm" variant="outline">
                        {task.boardName}
                      </Badge>
                      <Badge size="sm" variant="subtle">
                        {task.columnName}
                      </Badge>
                    </>
                  }
                  extraActions={taskActions.extraActions}
                />
              ))}

              {filteredTasks.length > visibleTasks.length && (
                <Button
                  variant="outline"
                  onClick={() => setVisibleCount(visibleCount + PAGE_SIZE)}
                  w="full"
                >
                  Show more ({filteredTasks.length - visibleTasks.length} left)
                </Button>
              )}

              {filteredTasks.length === 0 && (
                <Box w="full" p="8" textAlign="center">
                  <Text color="fg.muted">No tasks found matching your filters.</Text>
                </Box>
              )}
            </VStack>
          ) : (
            <HStack gap="6" justifyContent="flex-start" alignItems="flex-start" flexWrap="wrap">
              {groupByBoard(filteredTasks).map(({ boardId, name, tasks }) => (
                <Box key={boardId} borderRadius="lg" minW="300px" p="4" bg="bg.muted">
                  <Text mb="4" fontWeight="semibold">
                    {name} ({tasks.length})
                  </Text>
                  <VStack gap="2">
                    {tasks.map((task) => (
                      <Box
                        as="button"
                        key={task.id}
                        onClick={() => openEditDialog(task)}
                        cursor="pointer"
                        borderColor="border.default"
                        borderRadius="md"
                        borderWidth="1px"
                        w="full"
                        p="3"
                        textAlign="start"
                        bg="bg.default"
                      >
                        <VStack gap="2" justifyContent="flex-start" alignItems="start">
                          <Text fontSize="sm" fontWeight="medium">
                            {task.title}
                          </Text>
                          <HStack gap="2">
                            {task.priority && <PriorityBadge priority={task.priority} size="sm" />}
                            <Badge size="sm" variant="subtle">
                              {task.columnName}
                            </Badge>
                          </HStack>
                        </VStack>
                      </Box>
                    ))}
                  </VStack>
                </Box>
              ))}
            </HStack>
          )}
        </VStack>

        <TaskDialog
          open={isTaskDialogOpen}
          onOpenChange={setIsTaskDialogOpen}
          task={editingTask as Task | null}
          onSubmit={handleTaskSubmit}
          mode="edit"
        />
      </Box>
    </>
  );
}
