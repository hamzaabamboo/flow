import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { mockApi, getMockRoute } from '../../../test/mocks/api';
import { PomodoroTimer } from '../PomodoroTimer';

vi.mock('../../../api/client', async () => {
  const mocks = await import('../../../test/mocks/api');
  return { api: mocks.mockApi };
});

vi.mock('../chime', () => ({ playChime: vi.fn() }));

const pomodoro = getMockRoute(mockApi.api.pomodoro);
const active = pomodoro.active as { get: Mock; post: Mock };

const NOW = new Date('2026-12-24T03:00:00.000Z');
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60 * 1000);

const runningState = (startedMinutesAgo: number, overrides = {}) => ({
  type: 'work',
  duration: 1500,
  timeLeft: 1500,
  isRunning: true,
  startTime: minutesAgo(startedMinutesAgo),
  completedSessions: 0,
  ...overrides
});

const renderTimer = async () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <PomodoroTimer />
    </QueryClientProvider>
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
};

describe('PomodoroTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    localStorage.clear();
    pomodoro.get.mockResolvedValue({ data: [], error: null });
    pomodoro.post.mockResolvedValue({ data: {}, error: null });
    active.post.mockResolvedValue({ data: {}, error: null });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should show the real remaining time when reopened after ten minutes', async () => {
    active.get.mockResolvedValue({ data: runningState(10), error: null });

    await renderTimer();

    expect(screen.getByText('15:00')).toBeInTheDocument();
  });

  it('should not write to the server while the timer is only counting down', async () => {
    active.get.mockResolvedValue({ data: runningState(10), error: null });

    await renderTimer();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(90 * 1000);
    });

    expect(screen.getByText('13:30')).toBeInTheDocument();
    expect(active.post).not.toHaveBeenCalled();
  });

  it('should finish a session once when the time runs out', async () => {
    active.get.mockResolvedValue({ data: runningState(24), error: null });

    await renderTimer();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(65 * 1000);
    });

    expect(pomodoro.post).toHaveBeenCalledTimes(1);
    expect(pomodoro.post).toHaveBeenCalledWith(
      expect.objectContaining({ duration: 25, startTime: minutesAgo(24).toISOString() })
    );
    expect(active.post).toHaveBeenCalledTimes(1);
    expect(active.post).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'short-break', isRunning: false, completedSessions: 1 })
    );
  });

  it('should not finish a session that was paused on another device', async () => {
    active.get.mockResolvedValueOnce({ data: runningState(24), error: null }).mockResolvedValue({
      data: runningState(24, { isRunning: false, startTime: null, timeLeft: 600 }),
      error: null
    });

    await renderTimer();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(65 * 1000);
    });

    expect(pomodoro.post).not.toHaveBeenCalled();
    expect(active.post).not.toHaveBeenCalled();
    expect(screen.getByText('10:00')).toBeInTheDocument();
  });

  it('should keep the timer on screen when a refresh fails', async () => {
    active.get
      .mockResolvedValueOnce({ data: runningState(24), error: null })
      .mockResolvedValue({ data: null, error: { status: 502 } });

    await renderTimer();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30 * 1000);
    });

    expect(screen.getByText('00:30')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
  });

  it('should not count a skipped session as completed', async () => {
    active.get.mockResolvedValue({ data: runningState(1, { completedSessions: 3 }), error: null });

    await renderTimer();
    fireEvent.click(screen.getByRole('button', { name: 'Expand Timer' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(pomodoro.post).not.toHaveBeenCalled();
    expect(active.post).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'short-break', completedSessions: 3 })
    );
  });

  it("should show today's sessions instead of the running total", async () => {
    active.get.mockResolvedValue({
      data: runningState(1, { completedSessions: 41 }),
      error: null
    });
    pomodoro.get.mockResolvedValue({ data: [{ id: 's1' }, { id: 's2' }], error: null });

    await renderTimer();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Expand Timer' }));
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(screen.getByText('Sessions completed today: 2')).toBeInTheDocument();
  });
});
