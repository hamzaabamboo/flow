import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ActivePomodoroState } from '../../shared/types';
import { api } from '../../api/client';
import { useToaster } from '../../contexts/ToasterContext';
import { showBrowserNotification } from '../Layout/browserNotification';
import { playChime } from './chime';
import { describeFinished, formatTime, getNextTimer, getTimeLeft, IDLE_TIMER } from './timerState';

export interface TimerContextValue {
  display: string;
  isRunning: boolean;
  timer: ActivePomodoroState;
  timeLeft: number;
  hasTimer: boolean;
  isLoaded: boolean;
  loadFailed: boolean;
  saveFailed: boolean;
  isSaving: boolean;
  reload: () => void;
  toggle: () => void;
  reset: () => void;
  skip: () => void;
}

const TimerContext = createContext<TimerContextValue | null>(null);

export function TimerProvider({ children }: { children?: ReactNode }) {
  const queryClient = useQueryClient();
  const { toast } = useToaster();
  const [now, setNow] = useState(Date.now);
  const handledSessionRef = useRef<string | null>(null);

  const { data, isError, refetch } = useQuery<ActivePomodoroState | null>({
    queryKey: ['pomodoro', 'active'],
    queryFn: async () => {
      const { data: active, error } = await api.api.pomodoro.active.get();
      if (error) throw new Error('Failed to fetch timer state');
      return (active || null) as ActivePomodoroState | null;
    },
    staleTime: Infinity
  });

  const {
    mutate: save,
    isError: saveFailed,
    isPending: isSaving
  } = useMutation({
    networkMode: 'online',
    mutationFn: async (next: ActivePomodoroState) => {
      const { error } = await api.api.pomodoro.active.post({
        type: next.type,
        duration: next.duration,
        timeLeft: next.timeLeft,
        isRunning: next.isRunning,
        completedSessions: next.completedSessions,
        ...(next.taskId != null && { taskId: next.taskId }),
        ...(next.taskTitle != null && { taskTitle: next.taskTitle })
      });
      if (error) throw new Error('Failed to update timer state');
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pomodoro', 'active'] })
  });

  // Waits for the connection, so a session that ends offline is not lost
  const { mutate: saveSession } = useMutation({
    networkMode: 'online',
    mutationFn: async (finished: ActivePomodoroState) => {
      const endTime =
        new Date(finished.startTime ?? Date.now()).getTime() + finished.timeLeft * 1000;
      const { error } = await api.api.pomodoro.post({
        taskId: finished.taskId ?? undefined,
        duration: Math.floor(finished.duration / 60),
        startTime: new Date(endTime - finished.duration * 1000).toISOString()
      });
      if (error) throw new Error('Failed to save session');
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pomodoro', 'sessions'] })
  });

  const timer = data ?? IDLE_TIMER;
  const timeLeft = getTimeLeft(timer, now);
  const isFinished = timer.isRunning && timeLeft === 0;

  useEffect(() => {
    if (!timer.isRunning) return;

    const tick = () => setNow(Date.now());
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [timer.isRunning, timer.startTime]);

  const finish = async () => {
    const sessionKey = `${timer.type}|${timer.startTime}`;
    if (handledSessionRef.current === sessionKey) return;
    handledSessionRef.current = sessionKey;

    if (navigator.onLine) {
      const { data: latest, isError: refetchFailed } = await refetch();
      if (!refetchFailed && String(latest?.startTime) !== String(timer.startTime)) return;
    }

    const next = getNextTimer(timer, true);
    save(next, {
      onError: () => {
        handledSessionRef.current = null;
      }
    });
    if (timer.type === 'work') saveSession(timer);

    const { title, body } = describeFinished(timer, next);
    playChime();
    toast?.(body, { title, type: 'success', isReminder: true });
    void showBrowserNotification(title, body, 'pomodoro');
  };

  useEffect(() => {
    if (isFinished) void finish();
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [isFinished, timer]);

  const value = useMemo<TimerContextValue>(
    () => ({
      display: formatTime(timeLeft),
      isRunning: timer.isRunning,
      timer,
      timeLeft,
      hasTimer: data != null,
      isLoaded: data !== undefined,
      loadFailed: isError && data === undefined,
      saveFailed,
      isSaving,
      reload: () => void refetch(),
      toggle: () => save({ ...timer, timeLeft, isRunning: !timer.isRunning }),
      reset: () => save({ ...timer, timeLeft: timer.duration, isRunning: false }),
      skip: () => save(getNextTimer(timer, false))
    }),
    [data, isError, isSaving, refetch, save, saveFailed, timeLeft, timer]
  );

  return <TimerContext.Provider value={value}>{children}</TimerContext.Provider>;
}

export function useTimer() {
  const context = useContext(TimerContext);
  if (!context) throw new Error('useTimer must be used within TimerProvider');
  return context;
}
