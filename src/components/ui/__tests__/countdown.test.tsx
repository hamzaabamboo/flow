import { render, screen, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Countdown, describeCountdown } from '../countdown';

const NOW = new Date('2026-12-24T03:00:00Z').getTime();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe('describeCountdown', () => {
  it('should tick once a minute when more than an hour is left', () => {
    const result = describeCountdown(NOW + 2 * HOUR + 30_000, NOW);
    expect(result.text).toBe('2h 0m');
    expect(result.nextTickIn).toBe(30_001);
  });

  it('should tick each second and show seconds in the last hour', () => {
    const result = describeCountdown(NOW + 5 * MINUTE + 4_000, NOW);
    expect(result.text).toBe('5m 4s');
    expect(result.nextTickIn).toBe(1);
  });

  it('should tick once a minute and hide seconds when overdue', () => {
    const result = describeCountdown(NOW - (5 * MINUTE + 4_000), NOW);
    expect(result).toMatchObject({ text: '5m', isOverdue: true, nextTickIn: 56_000 });
    expect(describeCountdown(NOW - 4_000, NOW).text).toBe('<1m');
  });

  it('should keep days, hours and minutes for long spans', () => {
    expect(describeCountdown(NOW - (16 * 24 * HOUR + HOUR + 9 * MINUTE), NOW).text).toBe(
      '16d 1h 9m'
    );
  });
});

describe('Countdown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should update an overdue date once per minute', () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    render(<Countdown targetDate={new Date(NOW - 2 * HOUR)} />);
    expect(screen.getByText('Overdue 2h 0m')).toBeInTheDocument();

    setTimeoutSpy.mockClear();
    act(() => {
      vi.advanceTimersByTime(59_000);
    });
    expect(setTimeoutSpy).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(screen.getByText('Overdue 2h 1m')).toBeInTheDocument();
    expect(setTimeoutSpy).toHaveBeenCalledTimes(1);
  });

  it('should switch to seconds once less than an hour is left', () => {
    render(<Countdown targetDate={new Date(NOW + HOUR + 500)} />);
    expect(screen.getByText('1h 0m')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1_501);
    });
    expect(screen.getByText('59m 58s')).toBeInTheDocument();
  });
});
