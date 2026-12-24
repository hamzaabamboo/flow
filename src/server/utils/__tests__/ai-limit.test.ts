import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { limitAiUse } from '../ai-limit';

let nextUser = 0;

describe('limitAiUse', () => {
  let userId: string;

  const ask = (id = userId) => {
    const set: Parameters<typeof limitAiUse>[0]['set'] = { headers: {} };
    const answer = limitAiUse({ user: { id }, set });
    return { status: set.status, wait: set.headers['retry-after'], error: answer?.error };
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-24T00:00:00Z') });
    nextUser += 1;
    userId = `user-${nextUser}`;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('allows 30 requests a minute and says when to try again', () => {
    for (let count = 0; count < 30; count++) expect(ask().status).toBeUndefined();
    vi.advanceTimersByTime(20_000);

    expect(ask()).toEqual({
      status: 429,
      wait: '40',
      error: 'The assistant answers 30 requests per minute. Try again in 40 seconds.'
    });

    vi.advanceTimersByTime(40_000);
    expect(ask().status).toBeUndefined();
  });

  it('counts each user separately', () => {
    for (let count = 0; count < 31; count++) ask();

    expect(ask().status).toBe(429);
    expect(ask(`${userId}-other`).status).toBeUndefined();
  });

  it('allows 500 requests a day', () => {
    for (let count = 0; count < 500; count++) {
      expect(ask().status).toBeUndefined();
      vi.advanceTimersByTime(6_000);
    }

    expect(ask()).toMatchObject({
      status: 429,
      error: 'The assistant answers 500 requests per day. Try again in 24 hours.'
    });
    vi.advanceTimersByTime(24 * 3_600_000);
    expect(ask().status).toBeUndefined();
  });

  it('does not count refused requests', () => {
    for (let count = 0; count < 60; count++) ask();
    vi.advanceTimersByTime(60_000);

    expect(ask().status).toBeUndefined();
  });
});
