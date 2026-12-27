import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { showBrowserNotification } from '../components/Layout/browserNotification';
import { useAuth } from '../contexts/AuthContext';
import { AGENDA_CHANGE, TASK_VIEW_KEYS } from '../shared/queryKeys';

type Toast = (message: string, options?: { type?: 'success' | 'error' | 'info' }) => void;

// Global toast callback - will be set by ToasterProvider
let globalToast: Toast | null = null;

export function setGlobalToast(toast: Toast) {
  globalToast = toast;
}

interface LiveMessage {
  type: string;
  data?: { message?: string };
}

const REFRESH_DELAY_MS = 150;
const MAX_RETRY_DELAY_MS = 30_000;

const AFFECTED_KEYS: Record<string, string[]> = {
  'task-update': TASK_VIEW_KEYS,
  'subtask-update': [...TASK_VIEW_KEYS, 'subtasks'],
  'column-update': TASK_VIEW_KEYS,
  'board-update': TASK_VIEW_KEYS,
  'inbox-update': ['inbox', 'stats'],
  'pomodoro-event': ['pomodoro'],
  'pomodoro-state': ['pomodoro'],
  'reminder-update': ['reminders'],
  reminder: ['reminders']
};

export function useWebSocket() {
  const queryClient = useQueryClient();
  const { isAuthenticated } = useAuth();

  useEffect(() => {
    if (!isAuthenticated) return;

    let socket: WebSocket;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    let failedAttempts = 0;
    let wasConnected = false;
    const staleKeys = new Set<string>();

    const refreshSoon = (keys: string[]) => {
      for (const key of keys) staleKeys.add(key);
      refreshTimer ??= setTimeout(() => {
        refreshTimer = undefined;
        // The server also reports this tab's own changes, while the next one may still be on its way
        if (queryClient.isMutating({ mutationKey: AGENDA_CHANGE }) > 0) {
          refreshSoon([]);
          return;
        }
        for (const key of staleKeys) void queryClient.invalidateQueries({ queryKey: [key] });
        staleKeys.clear();
      }, REFRESH_DELAY_MS);
    };

    const handleMessage = (event: MessageEvent<string>) => {
      let message: LiveMessage;
      try {
        message = JSON.parse(event.data);
      } catch (error) {
        console.error('Failed to parse WebSocket message:', error);
        return;
      }

      refreshSoon(AFFECTED_KEYS[message.type] ?? []);

      if (message.type === 'reminder' && message.data?.message) {
        globalToast?.(`⏰ ${message.data.message}`, { type: 'info' });
        const { message: text } = message.data;
        void showBrowserNotification('⏰ HamFlow Reminder', text, `reminder-${text}`, {
          requireInteraction: true
        });
      }
    };

    const connect = () => {
      clearTimeout(retryTimer);
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(`${protocol}//${window.location.host}/ws`);

      // oxlint-disable-next-line unicorn/prefer-add-event-listener
      socket.onopen = () => {
        failedAttempts = 0;
        if (wasConnected) void queryClient.invalidateQueries();
        wasConnected = true;
      };
      // oxlint-disable-next-line unicorn/prefer-add-event-listener
      socket.onmessage = handleMessage;
      // oxlint-disable-next-line unicorn/prefer-add-event-listener
      socket.onclose = () => {
        failedAttempts += 1;
        retryTimer = setTimeout(connect, Math.min(1000 * 2 ** failedAttempts, MAX_RETRY_DELAY_MS));
      };
    };

    const reconnectNow = () => {
      const isAlive =
        socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING;
      if (!document.hidden && !isAlive) connect();
    };

    connect();
    document.addEventListener('visibilitychange', reconnectNow);
    window.addEventListener('online', reconnectNow);

    if ('Notification' in window && Notification.permission === 'default') {
      void Notification.requestPermission();
    }

    return () => {
      document.removeEventListener('visibilitychange', reconnectNow);
      window.removeEventListener('online', reconnectNow);
      clearTimeout(retryTimer);
      clearTimeout(refreshTimer);
      // oxlint-disable-next-line unicorn/prefer-add-event-listener
      socket.onclose = null;
      socket.close(1000, 'Component unmounted');
    };
  }, [isAuthenticated, queryClient]);
}
