import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Trash2 } from 'lucide-react';
import { navigate } from 'vike/client/router';
import { Box, VStack } from 'styled-system/jsx';
import { api } from '../../api/client';
import { refreshAfterCapture } from '../../components/QuickAdd/refreshAfterCapture';
import { Button } from '../../components/ui/button';
import { PageHeader } from '../../components/ui/page-header';
import { Skeleton } from '../../components/ui/skeleton';
import * as Card from '../../components/ui/styled/card';
import { Text } from '../../components/ui/text';
import { useSpace } from '../../contexts/SpaceContext';
import { useToaster } from '../../contexts/ToasterContext';
import type { BoardWithColumns } from '../../shared/types/board';
import { pickCaptureColumn, sortColumns } from '../../shared/utils/captureColumn';
import { useDialogs } from '../../utils/useDialogs';
import { InboxRow, type InboxEntry } from './InboxRow';
import { MoveDialog } from './MoveDialog';

const LOADING_ROWS = ['a', 'b', 'c', 'd', 'e', 'f'];

export default function InboxPage() {
  const { currentSpace } = useSpace();
  const queryClient = useQueryClient();
  const { toast } = useToaster();
  const { confirm } = useDialogs();
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [showDestinationModal, setShowDestinationModal] = useState(false);
  const [pendingItems, setPendingItems] = useState<string[]>([]);
  const [selectedColumn, setSelectedColumn] = useState<string>('');

  useEffect(() => {
    setSelectedItems(new Set());
    setPendingItems([]);
    setShowDestinationModal(false);
  }, [currentSpace]);

  const {
    data: items = [],
    isLoading,
    isLoadingError,
    refetch
  } = useQuery<InboxEntry[]>({
    queryKey: ['inbox', currentSpace],
    queryFn: async () => {
      const { data, error } = await api.api.inbox.get({ query: { space: currentSpace } });
      if (error) throw new Error('Failed to fetch inbox items');
      return data as unknown as InboxEntry[];
    }
  });

  const selectedIds = items.filter(({ id }) => selectedItems.has(id)).map(({ id }) => id);

  const { data: boards, refetch: refetchBoards } = useQuery<BoardWithColumns[]>({
    queryKey: ['boards', currentSpace],
    queryFn: async () => {
      const { data, error } = await api.api.boards.get({ query: { space: currentSpace } });
      if (error) throw new Error('Failed to fetch boards');
      return data as unknown as BoardWithColumns[];
    }
  });

  const destinations =
    boards?.map((board) => ({
      ...board,
      columns: sortColumns(board.columns, board.columnOrder)
    })) ?? [];

  const convertToTasks = useMutation({
    mutationFn: async ({ itemIds, columnId }: { itemIds: string[]; columnId: string }) => {
      const results = await Promise.all(
        itemIds.map((itemId) => api.api.inbox.convert.post({ itemId, columnId }))
      );
      return results.filter(({ error }) => error).length;
    },
    onSettled: () => void refreshAfterCapture(queryClient)
  });

  const deleteItems = useMutation({
    mutationFn: async (itemIds: string[]) => {
      const { data, error } = await api.api.inbox.delete.post({ itemIds });
      if (error) throw new Error('Failed to delete items');
      return data;
    },
    onSuccess: () => {
      void refreshAfterCapture(queryClient);
      toast?.('Items deleted', { type: 'success' });
      setSelectedItems(new Set());
    },
    onError: () => {
      toast?.('Failed to delete items', { type: 'error' });
    }
  });

  const openDestinationModal = (itemId?: string) => {
    if (!boards) {
      toast?.('Your boards are not loaded yet. Try again', { type: 'error' });
      void refetchBoards();
      return;
    }

    const itemsToConvert = itemId ? [itemId] : selectedIds;

    const defaultColumn = destinations.flatMap(
      (board) => pickCaptureColumn(board.columns) ?? []
    )[0];

    if (!defaultColumn) {
      toast?.('No boards available. Please create a board first', { type: 'error' });
      return;
    }

    setPendingItems(itemsToConvert);
    setSelectedColumn(defaultColumn.id);
    setShowDestinationModal(true);
  };

  const handleConfirmConvert = async () => {
    if (!selectedColumn) {
      toast?.('Please select a destination', { type: 'error' });
      return;
    }

    const board = destinations.find(({ columns }) =>
      columns.some((column) => column.id === selectedColumn)
    );
    const total = pendingItems.length;
    const failed = await convertToTasks
      .mutateAsync({ itemIds: pendingItems, columnId: selectedColumn })
      .catch(() => total);

    setShowDestinationModal(false);
    setPendingItems([]);
    setSelectedItems(new Set());

    if (failed > 0) {
      toast?.(`${failed} of ${total} items could not be moved and stay in the inbox`, {
        type: 'error'
      });
      return;
    }

    toast?.(total === 1 ? 'Item converted to task' : `${total} items converted to tasks`, {
      type: 'success'
    });
    if (board) await navigate(`/board/${board.id}`);
  };

  const toggleItemSelection = (itemId: string) => {
    const newSelection = new Set(selectedItems);
    if (newSelection.has(itemId)) {
      newSelection.delete(itemId);
    } else {
      newSelection.add(itemId);
    }
    setSelectedItems(newSelection);
  };

  const handleDelete = async (itemIds: string[]) => {
    const first = items.find(({ id }) => itemIds.includes(id));
    const subject = itemIds.length === 1 ? `"${first?.title}"` : `${itemIds.length} items`;
    const confirmed = await confirm({
      title: itemIds.length === 1 ? 'Delete item' : 'Delete items',
      description: `Are you sure you want to delete ${subject}? This action cannot be undone.`,
      confirmText: 'Delete',
      variant: 'danger'
    });
    if (confirmed) deleteItems.mutate(itemIds);
  };

  const renderItems = () => {
    if (isLoading) {
      return (
        <VStack role="status" aria-label="Loading inbox" gap="3" alignItems="stretch" p="3.5">
          {LOADING_ROWS.map((key) => (
            <Skeleton key={key} h="8" />
          ))}
        </VStack>
      );
    }

    if (isLoadingError) {
      return (
        <VStack gap="3" py="8" px="4" textAlign="center">
          <Text role="alert">Could not load your inbox.</Text>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Try again
          </Button>
        </VStack>
      );
    }

    if (items.length === 0) {
      return (
        <VStack gap="1" py="8" px="4" textAlign="center">
          <Text fontWeight="medium">Your {currentSpace} inbox is empty</Text>
          <Text color="fg.muted" fontSize="sm">
            Items arrive here from the command bar, the browser extension and messages
          </Text>
        </VStack>
      );
    }

    return (
      <Box role="list" aria-label="Inbox items">
        {items.map((item) => (
          <InboxRow
            key={item.id}
            item={item}
            isSelected={selectedItems.has(item.id)}
            onToggle={() => toggleItemSelection(item.id)}
            onMove={() => openDestinationModal(item.id)}
            onDelete={() => void handleDelete([item.id])}
          />
        ))}
      </Box>
    );
  };

  return (
    <VStack gap="4" alignItems="stretch" maxW="1180px">
      <PageHeader
        title="Inbox"
        description={
          items.length > 0
            ? `${items.length} to sort into boards`
            : 'Sort incoming items into boards'
        }
        actions={
          selectedIds.length > 0 && (
            <>
              <Button
                onClick={() => openDestinationModal()}
                variant="outline"
                size="sm"
                h={{ base: '11', lg: '9' }}
              >
                <ArrowRight />
                Move to board ({selectedIds.length})
              </Button>
              <Button
                onClick={() => void handleDelete(selectedIds)}
                variant="outline"
                size="sm"
                h={{ base: '11', lg: '9' }}
                color="red.11"
              >
                <Trash2 />
                Delete ({selectedIds.length})
              </Button>
              <Button
                onClick={() => setSelectedItems(new Set())}
                variant="ghost"
                size="sm"
                h={{ base: '11', lg: '9' }}
              >
                Clear selection
              </Button>
            </>
          )
        }
      />

      <Card.Root w="full" overflow="hidden">
        {renderItems()}
      </Card.Root>

      <MoveDialog
        open={showDestinationModal}
        count={pendingItems.length}
        boards={destinations}
        columnId={selectedColumn}
        isMoving={convertToTasks.isPending}
        onColumnChange={setSelectedColumn}
        onOpenChange={setShowDestinationModal}
        onConfirm={() => void handleConfirmConvert()}
      />
    </VStack>
  );
}
