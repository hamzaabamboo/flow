import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { HStack, VStack } from 'styled-system/jsx';
import { api } from '../../api/client';
import { Button } from '../ui/button';
import { Text } from '../ui/text';

interface TaskMatch {
  id: string;
  title: string;
  boardId: string | null;
  boardName: string | null;
  columnName: string | null;
  completed: boolean;
}

interface TaskMatchesProps {
  text: string;
  onOpen: (path: string) => void;
}

const MIN_LENGTH = 2;
const MATCH_LIMIT = 5;
const TYPING_DELAY_MS = 250;

export function TaskMatches({ text, onOpen }: TaskMatchesProps) {
  const [search, setSearch] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), TYPING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const { data: matches = [], isLoadingError } = useQuery<TaskMatch[]>({
    queryKey: ['tasks', 'search', search],
    queryFn: async () => {
      const { data, error } = await api.api.tasks.get({ query: { search } });
      if (error) throw new Error('Failed to search tasks');
      return (data as unknown as TaskMatch[])
        .toSorted((a, b) => Number(a.completed) - Number(b.completed))
        .slice(0, MATCH_LIMIT);
    },
    enabled: search.length >= MIN_LENGTH
  });

  if (isLoadingError) {
    return (
      <Text role="alert" px="6" pb="4" color="fg.muted" fontSize="sm">
        Could not search your tasks.
      </Text>
    );
  }
  if (matches.length === 0) return null;

  return (
    <VStack gap="1" alignItems="stretch" px="6" pb="4">
      <Text color="fg.muted" fontSize="sm" fontWeight="medium">
        Tasks
      </Text>
      {matches.map(({ id, title, boardId, boardName, columnName, completed }) => (
        <Button
          key={id}
          variant="ghost"
          size="sm"
          onClick={() => onOpen(boardId ? `/board/${boardId}?task=${id}` : '/tasks')}
          justifyContent="flex-start"
          fontWeight="normal"
        >
          <HStack gap="2" minW="0">
            <Search width="14" height="14" />
            <Text
              color={completed ? 'fg.muted' : 'fg.default'}
              textDecoration={completed ? 'line-through' : 'none'}
              truncate
            >
              {title}
            </Text>
            <Text flexShrink="0" color="fg.muted" fontSize="xs">
              {[boardName, columnName].filter(Boolean).join(' → ')}
            </Text>
          </HStack>
        </Button>
      ))}
    </VStack>
  );
}
