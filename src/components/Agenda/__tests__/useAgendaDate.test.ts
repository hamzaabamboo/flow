import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAgendaDate } from '../useAgendaDate';

describe('useAgendaDate', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-24T10:00:00+09:00') });
    window.history.replaceState({}, '', '/agenda');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the chosen day in the URL across a reload', () => {
    const { result, unmount } = renderHook(() => useAgendaDate());
    act(() => result.current.selectDate('2026-12-25'));
    expect(window.location.search).toBe('?date=2026-12-25');
    unmount();

    expect(renderHook(() => useAgendaDate()).result.current.selectedDate).toBe('2026-12-25');
  });

  it('does not pin today, so the page moves on after midnight', () => {
    const { result } = renderHook(() => useAgendaDate());
    act(() => result.current.selectDate('2026-12-20'));
    act(() => result.current.selectDate('2026-12-24'));
    expect(window.location.search).toBe('');

    act(() => {
      vi.setSystemTime(new Date('2026-12-25T07:00:00+09:00'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current).toMatchObject({ selectedDate: '2026-12-25', today: '2026-12-25' });
  });

  it('uses the JST day early in the morning', () => {
    vi.setSystemTime(new Date('2026-12-24T00:30:00+09:00'));
    expect(renderHook(() => useAgendaDate()).result.current.selectedDate).toBe('2026-12-24');
  });

  it('keeps other parameters and ignores a broken date', () => {
    window.history.replaceState({}, '', '/agenda?view=week&date=tomorrow');
    const { result } = renderHook(() => useAgendaDate());
    expect(result.current.selectedDate).toBe('2026-12-24');
    act(() => result.current.selectDate('2026-12-31'));
    expect(window.location.search).toBe('?view=week&date=2026-12-31');
  });
});
