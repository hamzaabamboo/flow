import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  normalizeCompletionDate,
  normalizeRecurringEndDate,
  resolveInstanceDate
} from '../task-dates';

describe('task dates', () => {
  const timeZone = process.env.TZ;

  afterEach(() => {
    vi.useRealTimers();
    process.env.TZ = timeZone;
  });

  it.each(['UTC', 'Asia/Tokyo'])(
    'should file an afternoon completion under the same JST day on a %s server',
    (serverZone) => {
      process.env.TZ = serverZone;
      vi.useFakeTimers({ now: new Date('2026-12-24T07:00:00Z') });

      expect(normalizeCompletionDate()).toBe('2026-12-24');
      expect(() => normalizeCompletionDate('not a date')).toThrow('Invalid instance date');
      expect(normalizeCompletionDate('2026-12-24T16:00:00Z')).toBe('2026-12-25');
      expect(normalizeCompletionDate('2026-01-02')).toBe('2026-01-02');
    }
  );

  it('should end a series at the end of the chosen JST day', () => {
    expect(normalizeRecurringEndDate('2026-12-31')?.toISOString()).toBe('2026-12-31T14:59:59.000Z');
    expect(normalizeRecurringEndDate('')).toBeNull();
    expect(normalizeRecurringEndDate(null)).toBeNull();
  });

  it('should keep the time of day when only a date is given', () => {
    const anchor = new Date('2026-01-05T09:30:00Z');
    expect(resolveInstanceDate('2026-12-31', anchor).toISOString()).toBe(
      '2026-12-31T09:30:00.000Z'
    );
  });
});
