import type { CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Box, HStack, VStack } from 'styled-system/jsx';
import { css } from 'styled-system/css';
import { api } from '../../api/client';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Text } from '../ui/text';
import { useTimer } from './TimerProvider';

const TAP_HEIGHT = { base: '11', md: '9' } as const;

export function TimerPanel() {
  const {
    display,
    timer,
    timeLeft,
    hasTimer,
    isLoaded,
    loadFailed,
    saveFailed,
    isSaving,
    reload,
    toggle,
    reset,
    skip
  } = useTimer();

  const { data: sessionsToday } = useQuery({
    queryKey: ['pomodoro', 'sessions', timer.completedSessions],
    queryFn: async () => {
      const { data, error } = await api.api.pomodoro.get();
      if (error) throw new Error('Failed to fetch sessions');
      return data ?? [];
    },
    enabled: isLoaded
  });

  if (loadFailed) {
    return (
      <VStack gap="3" py="4">
        <Text role="alert" color="fg.muted" fontSize="sm">
          Could not load the timer.
        </Text>
        <Button variant="outline" size="sm" minH={TAP_HEIGHT} onClick={reload}>
          Try again
        </Button>
      </VStack>
    );
  }

  const progress = ((timer.duration - timeLeft) / timer.duration) * 100;

  return (
    <VStack gap="4" alignItems="stretch">
      <VStack gap="1">
        <Badge size="sm" data-session-type={timer.type} textTransform="capitalize">
          {timer.type.replace('-', ' ')}
        </Badge>
        <Text role="timer" fontSize="5xl" fontWeight="semibold" fontVariantNumeric="tabular-nums">
          {display}
        </Text>
        {timer.taskTitle && (
          <Text
            maxW="full"
            color="fg.muted"
            fontSize="sm"
            textAlign="center"
            lineClamp={2}
            overflowWrap="anywhere"
          >
            {timer.taskTitle}
          </Text>
        )}
      </VStack>

      <Box borderRadius="full" height="1" bg="bg.muted" overflow="hidden">
        <Box
          className={css({ width: 'var(--progress)' })}
          data-session-type={timer.type}
          style={{ '--progress': `${progress}%` } as CSSProperties}
          height="full"
          bg="colorPalette.default"
        />
      </Box>

      <HStack gap="2">
        <Button
          variant="outline"
          size="sm"
          flex="1"
          minH={TAP_HEIGHT}
          onClick={toggle}
          disabled={!isLoaded || isSaving}
        >
          {timer.isRunning ? 'Pause' : 'Start'}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          flex="1"
          minH={TAP_HEIGHT}
          onClick={reset}
          disabled={!hasTimer || isSaving}
        >
          Reset
        </Button>
        <Button
          variant="ghost"
          size="sm"
          flex="1"
          minH={TAP_HEIGHT}
          onClick={skip}
          disabled={!hasTimer || isSaving}
        >
          Skip
        </Button>
      </HStack>

      {saveFailed && (
        <Text role="alert" color="red.11" fontSize="sm" textAlign="center">
          The timer was not saved. Try again.
        </Text>
      )}

      <Text color="fg.muted" fontSize="xs" textAlign="center" fontVariantNumeric="tabular-nums">
        Sessions completed today: {sessionsToday?.length ?? '–'}
      </Text>
    </VStack>
  );
}
