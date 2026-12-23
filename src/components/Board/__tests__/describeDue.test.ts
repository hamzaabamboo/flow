import { describe, expect, it } from 'vitest';
import type { CalendarEvent } from '../../../shared/types';
import { describeDue } from '../describeDue';

const now = new Date('2026-12-24T12:00:00+09:00');
const due = (dueDate?: string, extra: Partial<CalendarEvent> = {}) =>
  describeDue({ id: 't', title: 't', type: 'task', dueDate, ...extra }, now);

describe('describeDue', () => {
  it.each([
    [undefined, 'No date', 'plain'],
    ['2026-12-12T00:00:00+09:00', 'Sat, Dec 12 · 12d\u00a0overdue', 'late'],
    ['2026-12-24T09:00:00+09:00', 'Thu, Dec 24 · 09:00 · Overdue', 'late'],
    ['2026-12-24T00:00:00+09:00', 'Thu, Dec 24 · Today', 'today'],
    ['2026-12-24T15:00:00+09:00', 'Thu, Dec 24 · 15:00 · Today', 'today'],
    ['2026-12-25T00:30:00+09:00', 'Fri, Dec 25 · 00:30 · Tomorrow', 'plain'],
    ['2027-01-02T23:00:00+09:00', 'Sat, Jan 2 · 23:00 · in\u00a09d', 'plain']
  ])('should describe %s', (dueDate, text, tone) => {
    expect(due(dueDate)).toEqual({ text, tone });
  });

  it('should not call finished work or a declined event overdue', () => {
    expect(due('2026-12-12T00:00:00+09:00', { completed: true })).toEqual({
      text: 'Sat, Dec 12',
      tone: 'plain'
    });
    expect(due('2026-12-12T18:00:00+09:00', { labels: ['event', 'status:not_going'] })).toEqual({
      text: 'Sat, Dec 12 · 18:00',
      tone: 'plain'
    });
  });

  it('should add the year to a finished date of another year', () => {
    expect(due('2025-12-12T00:00:00+09:00', { completed: true }).text).toBe('Fri, Dec 12, 2025');
  });
});
