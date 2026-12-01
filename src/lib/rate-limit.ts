/**
 * Fixed-window rate limiter stored in Postgres, so limits hold across serverless instances.
 * - consumeRateLimit(key, limit, windowSeconds, now?): records a hit; returns false when the caller exceeded limit in the current window.
 * - pruneRateLimits(now?): deletes windows older than one day.
 */
import 'server-only';
import { db } from './db';

export async function consumeRateLimit(key: string, limit: number, windowSeconds: number, now = new Date()): Promise<boolean> {
  const windowMs = windowSeconds * 1000;
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const [row] = await db()<{ count: number }[]>`
    insert into rate_limits (key, window_start, count) values (${key}, ${windowStart}, 1)
    on conflict (key, window_start) do update set count = rate_limits.count + 1
    returning count`;
  return row.count <= limit;
}

export async function pruneRateLimits(now = new Date()): Promise<void> {
  await db()`delete from rate_limits where window_start < ${new Date(now.getTime() - 86_400_000)}`;
}
