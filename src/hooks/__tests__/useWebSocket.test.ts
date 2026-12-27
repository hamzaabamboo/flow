import { AGENDA_CHANGE } from '../../shared/queryKeys';
import { describe, it, expect, beforeEach, vi, afterEach, type MockInstance } from 'vitest';
import { renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { setGlobalToast, useWebSocket } from '../useWebSocket';

const auth = vi.hoisted(() => ({ isAuthenticated: true }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth }));

class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 3;
  static all: FakeSocket[] = [];

  readyState = FakeSocket.CONNECTING;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  close = vi.fn();

  constructor(public url: string) {
    FakeSocket.all.push(this);
  }

  open() {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.();
  }

  receive(message: unknown) {
    this.onmessage?.({ data: typeof message === 'string' ? message : JSON.stringify(message) });
  }

  drop() {
    this.readyState = FakeSocket.CLOSED;
    this.onclose?.();
  }
}

describe('useWebSocket', () => {
  let queryClient: QueryClient;
  let invalidate: MockInstance<QueryClient['invalidateQueries']>;

  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);

  const connect = () => {
    const hook = renderHook(() => useWebSocket(), { wrapper });
    FakeSocket.all[0]?.open();
    return hook;
  };

  const refreshedKeys = () => {
    vi.advanceTimersByTime(200);
    return invalidate.mock.calls.map(([filters]) => filters?.queryKey?.[0]);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', FakeSocket);
    FakeSocket.all = [];
    auth.isAuthenticated = true;
    queryClient = new QueryClient();
    invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('should connect with the session cookie only', () => {
    connect();
    expect(FakeSocket.all.map((socket) => socket.url)).toEqual([`ws://${window.location.host}/ws`]);
  });

  it('should not connect before sign-in', () => {
    auth.isAuthenticated = false;
    connect();
    expect(FakeSocket.all).toHaveLength(0);
  });

  it('should refresh every task view when a task changes', () => {
    connect();
    FakeSocket.all[0].receive({ type: 'task-update', data: { taskId: 't1' } });
    expect(refreshedKeys()).toEqual(['tasks', 'allTasks', 'board', 'boards', 'calendar', 'stats']);
  });

  it('should wait with the refresh until a running agenda change is saved', async () => {
    connect();
    const change = queryClient.getMutationCache().build(queryClient, {
      mutationKey: AGENDA_CHANGE,
      mutationFn: () => new Promise((resolve) => setTimeout(resolve, 1000))
    });
    const saving = change.execute(undefined);
    await vi.advanceTimersByTimeAsync(0);
    FakeSocket.all[0].receive({ type: 'task-update' });
    expect(refreshedKeys()).toEqual([]);

    await vi.advanceTimersByTimeAsync(1000);
    await saving;
    expect(refreshedKeys()).toContain('calendar');
  });

  it('should refresh once for a burst of changes', () => {
    connect();
    for (let i = 0; i < 40; i++) FakeSocket.all[0].receive({ type: 'task-update' });
    expect(refreshedKeys()).toHaveLength(6);
  });

  it.each([
    ['board-update', 'boards'],
    ['column-update', 'boards'],
    ['subtask-update', 'subtasks'],
    ['inbox-update', 'inbox'],
    ['pomodoro-state', 'pomodoro'],
    ['reminder-update', 'reminders']
  ])('should refresh after %s', (type, key) => {
    connect();
    FakeSocket.all[0].receive({ type });
    expect(refreshedKeys()).toContain(key);
  });

  it('should show reminders as a toast and a notification', async () => {
    const shown = Object.assign(new EventTarget(), { close: vi.fn() });
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => undefined);
    const notification = vi.fn(function (this: EventTarget) {
      return shown;
    });
    const toast = vi.fn();
    vi.stubGlobal('Notification', Object.assign(notification, { permission: 'granted' }));
    setGlobalToast(toast);

    connect();
    FakeSocket.all[0].receive({ type: 'reminder', data: { message: 'Test reminder' } });

    expect(toast).toHaveBeenCalledWith('⏰ Test reminder', { type: 'info' });
    await vi.waitFor(() =>
      expect(notification).toHaveBeenCalledWith(
        '⏰ HamFlow Reminder',
        expect.objectContaining({
          body: 'Test reminder',
          tag: 'reminder-Test reminder',
          requireInteraction: true
        })
      )
    );

    shown.dispatchEvent(new Event('click'));
    expect(focus).toHaveBeenCalled();
    expect(shown.close).toHaveBeenCalled();
  });

  it('should show notifications from the service worker, which phones require', async () => {
    const notification = vi.fn();
    const showNotification = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('Notification', Object.assign(notification, { permission: 'granted' }));
    vi.stubGlobal('navigator', {
      serviceWorker: { getRegistration: async () => ({ active: {}, showNotification }) }
    });

    connect();
    FakeSocket.all[0].receive({ type: 'reminder', data: { message: 'First' } });
    FakeSocket.all[0].receive({ type: 'reminder', data: { message: 'Second' } });

    await vi.waitFor(() => expect(showNotification).toHaveBeenCalledTimes(2));
    expect(showNotification.mock.calls.map(([, options]) => options.tag)).toEqual([
      'reminder-First',
      'reminder-Second'
    ]);
    expect(notification).not.toHaveBeenCalled();
  });

  it('should come back after a server restart and refresh what it missed', () => {
    connect();
    FakeSocket.all[0].receive({ type: 'server-shutdown' });
    FakeSocket.all[0].drop();
    vi.advanceTimersByTime(2000);
    expect(FakeSocket.all).toHaveLength(2);

    invalidate.mockClear();
    FakeSocket.all[1].open();
    expect(invalidate).toHaveBeenCalledWith();
  });

  it('should keep retrying at most 30 seconds apart', () => {
    connect();
    for (let i = 0; i < 20; i++) {
      FakeSocket.all.at(-1)!.drop();
      vi.advanceTimersByTime(30_000);
    }
    expect(FakeSocket.all).toHaveLength(21);
  });

  it('should reconnect at once when the network returns', () => {
    connect();
    FakeSocket.all[0].drop();
    window.dispatchEvent(new Event('online'));
    expect(FakeSocket.all).toHaveLength(2);
  });

  it('should ignore malformed messages', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    connect();
    FakeSocket.all[0].receive('invalid json');
    expect(consoleError).toHaveBeenCalled();
    expect(refreshedKeys()).toEqual([]);
    consoleError.mockRestore();
  });

  it('should close for good on unmount', () => {
    const { unmount } = connect();
    unmount();
    expect(FakeSocket.all[0].close).toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });
});
