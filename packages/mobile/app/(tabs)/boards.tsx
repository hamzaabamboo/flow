import { View, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { Surface, Text, useTheme, Button, Card, IconButton } from 'react-native-paper';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useBoards } from '@/hooks/useBoards';
import { useSpaceStore } from '@/store/spaceStore';
import type { Board } from '@/types';

interface BoardCardProps {
  board: Board;
  onPress: () => void;
}

function BoardCard({ board, onPress }: BoardCardProps) {
  const theme = useTheme();
  const spaceColor = board.space === 'work' ? theme.colors.primary : theme.colors.secondary;

  return (
    <Card
      style={[styles.boardCard, { backgroundColor: theme.colors.surface }]}
      mode="elevated"
      elevation={2}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
    >
      <Card.Content style={styles.boardContent}>
        <View style={[styles.boardIcon, { backgroundColor: spaceColor }]}>
          <Text variant="headlineMedium" style={{ color: '#fff', fontWeight: '700' }}>
            {board.name.substring(0, 2).toUpperCase()}
          </Text>
        </View>
        <View style={styles.boardInfo}>
          <Text variant="titleMedium" style={{ fontWeight: '700', color: theme.colors.onSurface }}>
            {board.name}
          </Text>
          {board.description && (
            <Text
              variant="bodySmall"
              style={{ color: theme.colors.onSurfaceVariant, marginTop: 4 }}
            >
              {board.description}
            </Text>
          )}
          <View style={styles.boardMeta}>
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              {board.space === 'work' ? '💼 Work' : '🏠 Personal'}
            </Text>
          </View>
        </View>
        <IconButton icon="chevron-right" size={24} iconColor={theme.colors.onSurfaceVariant} />
      </Card.Content>
    </Card>
  );
}

export default function BoardsScreen() {
  const theme = useTheme();
  const currentSpace = useSpaceStore((state) => state.currentSpace);
  const router = useRouter();
  const { data: boards, isLoading, isError, refetch } = useBoards(currentSpace);

  const openBoard = (board: Board) =>
    router.navigate({
      pathname: '/tasks',
      params: { boardId: board.id, boardName: board.name }
    });

  return (
    <Surface style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* Header */}
      <View style={styles.header}>
        <Text variant="headlineMedium" style={[styles.title, { color: theme.colors.onBackground }]}>
          Boards
        </Text>
        <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
          Tap a board to see its open tasks
        </Text>
      </View>

      {/* Boards List */}
      {!boards || boards.length === 0 ? (
        <View style={styles.emptyState}>
          <Text variant="bodyLarge" style={{ color: theme.colors.onSurfaceVariant }}>
            {isLoading
              ? 'Loading boards...'
              : isError
                ? 'Could not load your boards'
                : 'No boards in this space'}
          </Text>
          {isError && (
            <Button mode="outlined" onPress={() => refetch()} style={styles.retry}>
              Try again
            </Button>
          )}
        </View>
      ) : (
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={isLoading} onRefresh={refetch} />}
        >
          {boards.map((board) => (
            <BoardCard key={board.id} board={board} onPress={() => openBoard(board)} />
          ))}
        </ScrollView>
      )}
    </Surface>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16
  },
  title: {
    fontWeight: '700',
    marginBottom: 4
  },
  scrollView: {
    flex: 1
  },
  listContent: {
    padding: 20,
    paddingBottom: 90,
    gap: 12
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32
  },
  boardCard: {
    borderRadius: 12
  },
  boardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8
  },
  boardIcon: {
    width: 64,
    height: 64,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center'
  },
  boardInfo: {
    flex: 1,
    marginLeft: 16
  },
  boardMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    gap: 12
  },
  retry: {
    marginTop: 12
  }
});
