import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { navigate } from 'vike/client/router';
import { useSpace } from '../../contexts/SpaceContext';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../../components/ui/button';
import * as Card from '../../components/ui/styled/card';
import { Text } from '../../components/ui/text';
import { BoardDialog } from '../../components/Board/BoardDialog';
import { VStack, HStack, Box, Flex } from 'styled-system/jsx';
import type { Board } from '~/shared/types/board';
import { Heading } from '~/components/ui/heading';
import { PageHeader } from '~/components/ui/page-header';
import { Spinner } from '~/components/ui/spinner';

type ListedBoard = Board & { taskCount: number; lastActivityAt: string };

const formatActivity = (date: string) =>
  new Date(date).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Tokyo'
  });

export default function BoardsPage() {
  const { currentSpace } = useSpace();
  const { isAuthenticated, login } = useAuth();
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const {
    data: boards,
    isLoading,
    isError,
    refetch
  } = useQuery<ListedBoard[]>({
    queryKey: ['boards', currentSpace],
    queryFn: async () => {
      const response = await fetch(`/api/boards?space=${currentSpace}`, {
        credentials: 'include'
      });
      if (!response.ok) throw new Error('Failed to fetch boards');
      return response.json();
    },
    enabled: isAuthenticated,
    select: (list) =>
      list.toSorted((a, b) => Date.parse(b.lastActivityAt) - Date.parse(a.lastActivityAt))
  });

  // Redirect to login if not authenticated
  if (!isAuthenticated) {
    return (
      <VStack gap="4" justifyContent="center" alignItems="center" minHeight="60vh">
        <Heading as="h1" fontSize="xl" fontWeight="bold">
          Please log in to continue
        </Heading>
        <Button onClick={() => login()} variant="solid">
          Log in with OAuth
        </Button>
      </VStack>
    );
  }

  return (
    <VStack gap="4" alignItems="stretch" maxW="1180px">
      <BoardDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSuccess={(boardId) => void navigate(`/board/${boardId}`)}
      />

      <PageHeader
        title="Boards"
        description={`Your ${currentSpace} boards, latest activity first`}
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsDialogOpen(true)}
            h={{ base: '11', md: '9' }}
          >
            + New Board
          </Button>
        }
      />

      {isLoading ? (
        <HStack gap="3" justifyContent="center" py="16">
          <Spinner size="sm" />
          <Text color="fg.muted">Loading boards...</Text>
        </HStack>
      ) : isError && !boards ? (
        <VStack gap="3" py="16">
          <Text>Could not load your boards</Text>
          <Button variant="outline" onClick={() => void refetch()}>
            Try again
          </Button>
        </VStack>
      ) : !boards?.length ? (
        <Card.Root alignItems="center" p="8" textAlign="center">
          <Heading as="h2" fontSize="md">
            No boards yet in your {currentSpace} space
          </Heading>
          <Text mt="1" mb="4" color="fg.muted" fontSize="sm">
            Create your first board to get started with task management
          </Text>
          <Button variant="outline" onClick={() => setIsDialogOpen(true)}>
            + Create Your First Board
          </Button>
        </Card.Root>
      ) : (
        <Box
          display="grid"
          gap="3"
          gridTemplateColumns="repeat(auto-fill, minmax(min(100%, 280px), 1fr))"
        >
          {boards.map((board) => (
            <BoardCard key={board.id} board={board} />
          ))}
        </Box>
      )}
    </VStack>
  );
}

function BoardCard({ board }: { board: ListedBoard }) {
  return (
    <Card.Root asChild p="3.5" _hover={{ borderColor: 'border.default' }}>
      <a href={`/board/${board.id}`}>
        <Heading as="h2" fontSize={{ base: 'md', md: 'sm' }} lineClamp="2" overflowWrap="anywhere">
          {board.name}
        </Heading>
        {board.description && (
          <Text mt="0.5" color="fg.muted" fontSize="sm" lineClamp="2" overflowWrap="anywhere">
            {board.description}
          </Text>
        )}
        <Flex
          gap="1"
          justifyContent="space-between"
          flexWrap="wrap"
          mt="auto"
          pt="3"
          color="fg.muted"
          fontSize="xs"
          fontWeight="medium"
          fontVariantNumeric="tabular-nums"
        >
          <span>
            {board.taskCount} open {board.taskCount === 1 ? 'task' : 'tasks'}
          </span>
          <span>Last activity {formatActivity(board.lastActivityAt)}</span>
        </Flex>
        <Text mt="2" color="colorPalette.11" fontSize="xs" fontWeight="semibold">
          Open Board →
        </Text>
      </a>
    </Card.Root>
  );
}
