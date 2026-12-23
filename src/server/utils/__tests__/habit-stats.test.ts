import { describe, it, expect } from 'vitest';
import { calculateHabitStats, calculateStreak } from '../habit-stats';

const daily = { frequency: 'daily', targetDays: [] };
const mondayAndThursday = { frequency: 'weekly', targetDays: [1, 4] };

describe('calculateStreak', () => {
  it('should count consecutive days up to today', () => {
    const completed = new Set(['2026-12-22', '2026-12-23', '2026-12-24']);
    expect(calculateStreak(daily, completed, '2026-12-24')).toBe(3);
  });

  it('should keep the streak while today is still open', () => {
    const completed = new Set(['2026-12-22', '2026-12-23']);
    expect(calculateStreak(daily, completed, '2026-12-24')).toBe(2);
  });

  it('should end the streak after a missed day', () => {
    const completed = new Set(['2026-12-20', '2026-12-21', '2026-12-23']);
    expect(calculateStreak(daily, completed, '2026-12-24')).toBe(1);
  });

  it('should skip days a weekly habit is not due on', () => {
    const completed = new Set(['2026-12-14', '2026-12-17', '2026-12-21']);
    expect(calculateStreak(mondayAndThursday, completed, '2026-12-23')).toBe(3);
  });
});

describe('calculateHabitStats', () => {
  it('should not exceed 100% right after midnight in Japan', () => {
    const habit = { ...daily, createdAt: new Date('2026-12-23T14:00:00Z') };
    const completed = new Set(['2026-12-23', '2026-12-24']);

    expect(calculateHabitStats(habit, completed, '2026-12-24')).toEqual({
      totalCompletions: 2,
      expectedOccurrences: 2,
      completionRate: 100
    });
  });

  it('should not lower the rate while today is still open', () => {
    const habit = { ...daily, createdAt: new Date('2026-12-22T01:00:00Z') };
    const completed = new Set(['2026-12-22', '2026-12-23']);

    expect(calculateHabitStats(habit, completed, '2026-12-24').completionRate).toBe(100);
  });

  it('should count only due weekdays for a habit created before 09:00 in Japan', () => {
    const habit = { ...mondayAndThursday, createdAt: new Date('2026-12-13T23:00:00Z') };
    const completed = new Set(['2026-12-14', '2026-12-21']);

    expect(calculateHabitStats(habit, completed, '2026-12-23')).toEqual({
      totalCompletions: 2,
      expectedOccurrences: 3,
      completionRate: 67
    });
  });
});
