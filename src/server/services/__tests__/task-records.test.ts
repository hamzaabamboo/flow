import { describe, expect, it } from 'vitest';
import { toDate } from '../task-records';

describe('toDate', () => {
  it.each([
    ['2026-12-28', '2026-12-27T15:00:00.000Z'],
    ['2026-12-28T18:00:00', '2026-12-28T09:00:00.000Z'],
    ['2026-12-28T18:00:00Z', '2026-12-28T18:00:00.000Z'],
    ['2026-12-28T18:00:00+09:00', '2026-12-28T09:00:00.000Z']
  ])('should read %s as Japan time unless it names a zone', (value, expected) => {
    expect(toDate(value)?.toISOString()).toBe(expected);
  });

  it('should clear an empty date and refuse a broken one', () => {
    expect(toDate(null)).toBeNull();
    expect(() => toDate('soon')).toThrow('Invalid date');
  });
});
