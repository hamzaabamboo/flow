import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { X, Minimize2, Maximize2, Timer } from 'lucide-react';
import type { ActivePomodoroState } from '../../shared/types';
import { Text } from '../ui/text';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { IconButton } from '../ui/icon-button';
import { Box, HStack } from 'styled-system/jsx';
import { css } from 'styled-system/css';
import { api } from '../../api/client';
import { showBrowserNotification } from '../Layout/browserNotification';
import { playChime } from './chime';
import { onOpenTimer } from './openTimer';

const TIMERS = {
  work: 25 * 60, // 25 minutes
  'short-break': 5 * 60, // 5 minutes
  'long-break': 15 * 60 // 15 minutes
};

const SESSIONS_BEFORE_LONG_BREAK = 4;

const formatTime = (seconds: number) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};

export function PomodoroTimer({ taskId, taskTitle }: { taskId?: string; taskTitle?: string }) {
  const queryClient = useQueryClient();
  const [localTimeLeft, setLocalTimeLeft] = useState<number | null>(null);
  const [isMinimized, setIsMinimized] = useState(true);
  const [isHidden, setIsHidden] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('pomodoroHidden') === 'true';
    }
    return false;
  });
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const handledSessionRef = useRef<string | null>(null);

  // Fetch active timer state from server
  const { data: serverState, refetch: refetchState } = useQuery<ActivePomodoroState | null>({
    queryKey: ['pomodoro', 'active'],
    queryFn: async () => {
      const { data, error } = await api.api.pomodoro.active.get();
      if (error) throw new Error('Failed to fetch timer state');
      return (data || null) as ActivePomodoroState | null;
    },
    // Disable polling - rely on local timer and WebSocket for updates
    refetchInterval: false,
    // Only refetch on mount and when explicitly invalidated
    staleTime: Infinity
  });

  // Save hidden state to localStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('pomodoroHidden', isHidden.toString());
    }
  }, [isHidden]);

  useEffect(
    () =>
      onOpenTimer(() => {
        setIsHidden(false);
        setIsMinimized(false);
      }),
    []
  );

  // Update server state
  const updateStateMutation = useMutation({
    mutationFn: async (state: ActivePomodoroState) => {
      const { data, error } = await api.api.pomodoro.active.post({
        ...state,
        taskId: state.taskId ?? undefined,
        taskTitle: state.taskTitle ?? undefined
      });
      if (error) throw new Error('Failed to update state');
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pomodoro', 'active'] });
    },
    onError: () => {
      handledSessionRef.current = null;
    }
  });

  const { data: sessionsToday = [] } = useQuery({
    queryKey: ['pomodoro', 'sessions', serverState?.completedSessions ?? 0],
    queryFn: async () => {
      const { data, error } = await api.api.pomodoro.get();
      if (error) throw new Error('Failed to fetch sessions');
      return data ?? [];
    },
    enabled: !isHidden && !isMinimized
  });

  const saveSessionMutation = useMutation({
    mutationFn: async (finished: ActivePomodoroState) => {
      const endTime =
        new Date(finished.startTime ?? Date.now()).getTime() + finished.timeLeft * 1000;
      const { data, error } = await api.api.pomodoro.post({
        taskId: finished.taskId ?? undefined,
        duration: Math.floor(finished.duration / 60),
        startTime: new Date(endTime - finished.duration * 1000).toISOString()
      });
      if (error) throw new Error('Failed to save session');
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pomodoro', 'sessions'] });
    }
  });

  const advance = (finished: boolean) => {
    if (!serverState) return;

    const isWorkSession = serverState.type === 'work';
    const completedSessions = serverState.completedSessions + (isWorkSession && finished ? 1 : 0);
    const nextType = !isWorkSession
      ? 'work'
      : finished && completedSessions % SESSIONS_BEFORE_LONG_BREAK === 0
        ? 'long-break'
        : 'short-break';

    updateStateMutation.mutate({
      type: nextType,
      duration: TIMERS[nextType],
      timeLeft: TIMERS[nextType],
      isRunning: false,
      completedSessions,
      ...(serverState.taskId != null && { taskId: serverState.taskId }),
      ...(serverState.taskTitle != null && { taskTitle: serverState.taskTitle })
    });

    if (!finished) return;

    playChime();
    if (isWorkSession) {
      saveSessionMutation.mutate(serverState);
      void showBrowserNotification(
        'Pomodoro Complete!',
        `Great work! Time for a ${nextType === 'long-break' ? 'long' : 'short'} break.`,
        'pomodoro'
      );
    } else {
      void showBrowserNotification('Break Complete!', 'Ready to focus again?', 'pomodoro');
    }
  };

  const handleComplete = useCallback(async () => {
    if (!serverState) return;

    const sessionKey = `${serverState.type}|${serverState.startTime}`;
    if (handledSessionRef.current === sessionKey) return;
    handledSessionRef.current = sessionKey;

    if (navigator.onLine) {
      const { data: latest, isError } = await refetchState();
      if (!isError && String(latest?.startTime) !== String(serverState.startTime)) return;
    }

    advance(true);
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [serverState]);

  useEffect(() => {
    if (!serverState?.isRunning) {
      if (intervalRef.current) {
        clearTimeout(intervalRef.current);
        intervalRef.current = null;
      }
      setLocalTimeLeft(null); // Clear local time when paused
      return;
    }

    // Calculate time based on startTime for perfect sync across tabs
    if (serverState.startTime) {
      const tick = () => {
        const startTime = new Date(serverState.startTime!).getTime();
        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        const newTimeLeft = Math.max(0, serverState.timeLeft - elapsed);

        setLocalTimeLeft(newTimeLeft);

        if (newTimeLeft === 0) {
          void handleComplete();
          return;
        }

        // Schedule next tick
        intervalRef.current = setTimeout(tick, 1000);
      };

      // Start ticking
      tick();
    }

    return () => {
      if (intervalRef.current) {
        clearTimeout(intervalRef.current);
      }
    };
  }, [serverState, handleComplete]);

  const toggleTimer = () => {
    if (!serverState) {
      // Initialize with defaults
      updateStateMutation.mutate({
        type: 'work' as const,
        duration: TIMERS.work,
        timeLeft: TIMERS.work,
        isRunning: true,
        completedSessions: 0,
        ...(taskId != null && { taskId }),
        ...(taskTitle != null && { taskTitle })
      });
      setLocalTimeLeft(TIMERS.work);
    } else {
      const currentTime = localTimeLeft ?? serverState.timeLeft;
      updateStateMutation.mutate({
        type: serverState.type,
        duration: serverState.duration,
        timeLeft: currentTime,
        isRunning: !serverState.isRunning,
        completedSessions: serverState.completedSessions,
        ...(serverState.taskId != null && { taskId: serverState.taskId }),
        ...(serverState.taskTitle != null && { taskTitle: serverState.taskTitle })
      });
    }
  };

  const resetTimer = () => {
    if (!serverState) return;

    setLocalTimeLeft(null);
    updateStateMutation.mutate({
      type: serverState.type,
      duration: serverState.duration,
      timeLeft: serverState.duration,
      isRunning: false,
      completedSessions: serverState.completedSessions,
      ...(serverState.taskId != null && { taskId: serverState.taskId }),
      ...(serverState.taskTitle != null && { taskTitle: serverState.taskTitle })
    });
  };

  // Use local time if available, otherwise server time
  const displayTimeLeft = localTimeLeft ?? serverState?.timeLeft ?? TIMERS.work;
  const displayDuration = serverState?.duration ?? TIMERS.work;
  const progress = ((displayDuration - displayTimeLeft) / displayDuration) * 100;

  // If completely hidden, show a small floating button to restore
  if (isHidden) {
    return (
      <Box zIndex="50" position="fixed" right="8" bottom="8">
        <IconButton
          onClick={() => setIsHidden(false)}
          variant="solid"
          size="lg"
          aria-label="Show Pomodoro Timer"
          data-session-type={serverState?.type || 'work'}
          borderRadius="full"
        >
          <Timer />
        </IconButton>
      </Box>
    );
  }

  // Minimized view - just show timer and basic controls
  if (isMinimized) {
    return (
      <Box
        zIndex="50"
        position="fixed"
        right="8"
        bottom="8"
        borderColor="border.subtle"
        borderRadius="xl"
        borderWidth="2px"
        p="4"
        bg="bg.default"
      >
        <HStack gap="3" alignItems="center">
          <Text color="fg.default" fontFamily="mono" fontSize="2xl" fontWeight="bold">
            {formatTime(displayTimeLeft)}
          </Text>

          <Badge size="sm" data-session-type={serverState?.type || 'work'}>
            {(serverState?.type || 'work').replace('-', ' ')}
          </Badge>

          <Button
            onClick={toggleTimer}
            variant={serverState?.isRunning ? 'ghost' : 'solid'}
            size="sm"
            data-session-type={!serverState?.isRunning ? serverState?.type || 'work' : undefined}
          >
            {serverState?.isRunning ? 'Pause' : 'Start'}
          </Button>

          <IconButton
            onClick={() => setIsMinimized(false)}
            variant="ghost"
            size="sm"
            aria-label="Expand Timer"
          >
            <Maximize2 width="16" height="16" />
          </IconButton>

          <IconButton
            onClick={() => setIsHidden(true)}
            variant="ghost"
            size="sm"
            aria-label="Hide Timer"
          >
            <X width="16" height="16" />
          </IconButton>
        </HStack>
      </Box>
    );
  }

  // Full view
  return (
    <Box
      zIndex="50"
      position="fixed"
      right="8"
      bottom="8"
      borderColor="border.subtle"
      borderRadius="xl"
      borderWidth="2px"
      minWidth="280px"
      p="6"
      bg="bg.default"
    >
      {/* Header with minimize/close buttons */}
      <HStack justifyContent="space-between" alignItems="center" mb="4">
        <Badge
          variant="solid"
          colorPalette={
            (serverState?.type || 'work') === 'work'
              ? 'red'
              : (serverState?.type || 'work') === 'short-break'
                ? 'green'
                : 'blue'
          }
          fontSize="xs"
          letterSpacing="wide"
          textTransform="uppercase"
        >
          {(serverState?.type || 'work').replace('-', ' ')}
        </Badge>

        <HStack gap="1">
          <IconButton
            onClick={() => setIsMinimized(true)}
            variant="ghost"
            size="sm"
            aria-label="Minimize Timer"
          >
            <Minimize2 width="16" height="16" />
          </IconButton>
          <IconButton
            onClick={() => setIsHidden(true)}
            variant="ghost"
            size="sm"
            aria-label="Hide Timer"
          >
            <X width="16" height="16" />
          </IconButton>
        </HStack>
      </HStack>

      {/* Task Title */}
      {serverState?.taskTitle && (
        <Text mb="4" color="fg.muted" fontSize="xs" textAlign="center">
          {serverState.taskTitle}
        </Text>
      )}

      {/* Timer Display */}
      <Text
        color="fg.default"
        fontFamily="mono"
        fontSize="5xl"
        fontWeight="bold"
        textAlign="center"
      >
        {formatTime(displayTimeLeft)}
      </Text>

      {/* Progress Bar */}
      <Box borderRadius="xs" height="1" my="4" bg="bg.muted" overflow="hidden">
        <Box
          className={css({ width: 'var(--progress)', transition: 'width 0.5s ease' })}
          data-session-type={serverState?.type || 'work'}
          style={{ '--progress': `${progress}%` } as React.CSSProperties}
          height="full"
          bg="colorPalette.solid"
        />
      </Box>

      {/* Controls */}
      <HStack gap="2" justifyContent="center">
        <Button
          onClick={toggleTimer}
          variant={serverState?.isRunning ? 'outline' : 'solid'}
          size="sm"
          data-session-type={!serverState?.isRunning ? serverState?.type || 'work' : undefined}
        >
          {serverState?.isRunning ? 'Pause' : 'Start'}
        </Button>

        <Button onClick={resetTimer} variant="outline" size="sm" disabled={!serverState}>
          Reset
        </Button>

        <Button onClick={() => advance(false)} variant="outline" size="sm" disabled={!serverState}>
          Skip
        </Button>
      </HStack>

      {/* Session Counter */}
      <Text mt="4" color="fg.subtle" fontSize="xs" textAlign="center">
        Sessions completed today: {sessionsToday.length}
      </Text>
    </Box>
  );
}
