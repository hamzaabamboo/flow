import type { AuthUser } from '../auth/session';
import { errorResponse } from './errors';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

const LIMITS = [
  { requests: 30, windowMs: MINUTE_MS, period: 'minute' },
  { requests: 500, windowMs: DAY_MS, period: 'day' }
];

// Kept in memory: one server process runs, and a restart only resets the count
const usage = new Map<string, number[]>();

const describeWait = (ms: number) => {
  const minutes = Math.ceil(ms / MINUTE_MS);
  if (minutes <= 1) return `${Math.ceil(ms / 1000)} seconds`;
  return minutes < 120 ? `${minutes} minutes` : `${Math.ceil(minutes / 60)} hours`;
};

/** One allowance per user for everything that asks the AI model. */
export function limitAiUse({
  user,
  set
}: {
  user: Pick<AuthUser, 'id'>;
  set: { status?: number | string; headers: Record<string, string | number | undefined> };
}) {
  const now = Date.now();
  const recent = (usage.get(user.id) ?? []).filter((time) => now - time < DAY_MS);

  for (const { requests, windowMs, period } of LIMITS) {
    const oldestCounted = recent.at(-requests);
    if (oldestCounted === undefined || now - oldestCounted >= windowMs) continue;

    const waitMs = oldestCounted + windowMs - now;
    set.status = 429;
    set.headers['retry-after'] = String(Math.ceil(waitMs / 1000));
    return errorResponse(
      `The assistant answers ${requests} requests per ${period}. Try again in ${describeWait(waitMs)}.`
    );
  }

  usage.set(user.id, [...recent, now]);
  return undefined;
}
