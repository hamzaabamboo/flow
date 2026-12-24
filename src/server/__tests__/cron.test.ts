import { describe, expect, it, vi } from 'vitest';

const { logError } = vi.hoisted(() => ({ logError: vi.fn() }));

vi.mock('../db', () => ({ db: {} }));
vi.mock('../logger', () => ({ logger: { error: logError, warn: vi.fn(), info: vi.fn() } }));
vi.mock('@elysiajs/cron', () => ({ cron: () => (app: unknown) => app }));

import { runSafely } from '../cron';

describe('runSafely', () => {
  it('logs a failing job instead of letting the error stop the server', async () => {
    const failure = new Error('database is restarting');
    await expect(runSafely('reminder-sender', () => Promise.reject(failure))).resolves.toBe(
      undefined
    );
    expect(logError).toHaveBeenCalledWith(failure, 'Scheduled job failed: reminder-sender');
  });
});
