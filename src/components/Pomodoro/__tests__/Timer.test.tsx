import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { mockApi, getMockRoute } from '../../../test/mocks/api';
import { TimerPanel, TimerProvider, useTimer } from '..';
import { playChime } from '../chime';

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

const advance = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
};

function Row() {
  const { display, isRunning } = useTimer();
  return <p>{`Row ${display} ${isRunning ? 'running' : 'paused'}`}</p>;
}

const renderTimer = async (ui = <TimerPanel />) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, networkMode: 'always' },
      mutations: { networkMode: 'always' }
    }
  });
  render(
    <QueryClientProvider client={queryClient}>
      <TimerProvider>{ui}</TimerProvider>
    </QueryClientProvider>
  );
  await advance(0);
};

describe('Focus timer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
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
    await advance(90 * 1000);

    expect(screen.getByText('13:30')).toBeInTheDocument();
    expect(active.post).not.toHaveBeenCalled();
  });

  it('should finish a session once when the time runs out', async () => {
    active.get.mockResolvedValue({ data: runningState(24), error: null });

    await renderTimer();
    await advance(65 * 1000);

    expect(pomodoro.post).toHaveBeenCalledTimes(1);
    expect(pomodoro.post).toHaveBeenCalledWith(
      expect.objectContaining({ duration: 25, startTime: minutesAgo(24).toISOString() })
    );
    expect(playChime).toHaveBeenCalledTimes(1);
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
    await advance(65 * 1000);

    expect(pomodoro.post).not.toHaveBeenCalled();
    expect(active.post).not.toHaveBeenCalled();
    expect(screen.getByText('10:00')).toBeInTheDocument();
  });

  it('should keep the timer on screen when a refresh fails', async () => {
    active.get
      .mockResolvedValueOnce({ data: runningState(24), error: null })
      .mockResolvedValue({ data: null, error: { status: 502 } });

    await renderTimer();
    await advance(30 * 1000);

    expect(screen.getByText('00:30')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
  });

  it('should not count a skipped session as completed', async () => {
    active.get.mockResolvedValue({ data: runningState(1, { completedSessions: 3 }), error: null });

    await renderTimer();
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
    await advance(20);

    expect(screen.getByText('Sessions completed today: 2')).toBeInTheDocument();
  });

  it('should share one running time with every reader and draw nothing itself', async () => {
    active.get.mockResolvedValue({ data: runningState(10), error: null });

    await renderTimer(
      <>
        <Row />
        <Row />
      </>
    );

    expect(screen.getAllByText('Row 15:00 running')).toHaveLength(2);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(active.get).toHaveBeenCalledTimes(1);
  });

  it('should pause with the time that is left', async () => {
    active.get.mockResolvedValue({ data: runningState(10, { taskId: 't1' }), error: null });

    await renderTimer();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(active.post).toHaveBeenCalledWith(
      expect.objectContaining({ timeLeft: 900, isRunning: false, taskId: 't1' })
    );
  });

  it('should start a first timer from an empty state', async () => {
    active.get.mockResolvedValue({ data: null, error: null });

    await renderTimer();
    expect(screen.getByRole('button', { name: 'Reset' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeDisabled();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Start' }));
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(active.post).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'work', timeLeft: 1500, isRunning: true })
    );
  });

  it('should offer a retry instead of a fresh timer when loading fails', async () => {
    active.get
      .mockResolvedValueOnce({ data: null, error: { status: 502 } })
      .mockResolvedValue({ data: runningState(10), error: null });

    await renderTimer();
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(screen.getByText('15:00')).toBeInTheDocument();
  });

  it('should save a session that ended offline once the connection is back', async () => {
    active.get.mockResolvedValue({ data: runningState(24.9), error: null });
    active.post.mockResolvedValue({ data: {}, error: null });
    pomodoro.post.mockResolvedValue({ data: {}, error: null });
    await renderTimer();
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    onlineManager.setOnline(false);

    await advance(20_000);
    expect(pomodoro.post).not.toHaveBeenCalled();

    onLine.mockRestore();
    onlineManager.setOnline(true);
    await advance(100);
    expect(pomodoro.post).toHaveBeenCalledTimes(1);
    expect(pomodoro.post.mock.calls[0][0]).toMatchObject({ duration: 25 });
  });

  it('should say when a change was not saved', async () => {
    active.get.mockResolvedValue({ data: runningState(10), error: null });
    active.post.mockResolvedValue({ data: null, error: { status: 500 } });

    await renderTimer();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(screen.getByRole('alert')).toHaveTextContent('The timer was not saved. Try again.');
  });
});
