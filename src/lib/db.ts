/**
 * Direct Postgres connection (postgres.js) used by the server for all business data.
 * - db(): returns the shared connection pool (and keeps the Vercel instance alive until connections are idle).
 *   DATE columns are returned as plain 'YYYY-MM-DD' strings (bakery-local, no TZ shift).
 * - Tx, Sql: transaction / connection types.
 * Notes:
 * - Direct SQL gives real transactions and row locks (capacity and budget safety), which the Supabase Data API cannot provide.
 * - On Vercel use the Supabase session pooler (port 5432). The transaction pooler (6543) hangs when postgres.js pipelines
 *   several queries on one connection (Promise.all), verified 2026-11-30. Prepared statements stay disabled so either pooler
 *   mode works; max is 2 per instance in production to leave headroom in the 15-client session pool for scale-out and admin tools.
 * - Vercel suspends an instance right after its response and timers do not run while suspended, so idle connections were
 *   never closed and filled the pool (EMAXCONNSESSION, 2026-11-30). Like attachDatabasePool from @vercel/functions (which
 *   does not support postgres.js), every request on Vercel (VERCEL_REGION set) uses after() to keep its instance alive for
 *   the idle timeout + 1 s, so its connections close before suspension. Assumes all queries finish before the response
 *   (none started from after() or waitUntil). Outside a request scope after() throws, which is expected; any other error
 *   is logged once (the protection is then missing for that request).
 */
import 'server-only';
import { after } from 'next/server';
import postgres from 'postgres';
import { env } from './env';
import { log } from './log';

const IDLE_TIMEOUT_SECONDS = 5;

const globalForDb = globalThis as unknown as { sql?: postgres.Sql; keepAliveWarned?: boolean };

const waitForIdleTimeout = () => new Promise<void>((resolve) => setTimeout(resolve, (IDLE_TIMEOUT_SECONDS + 1) * 1000));

function keepInstanceAliveUntilIdle() {
  if (!process.env.VERCEL_REGION) return;
  try {
    after(waitForIdleTimeout);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes('outside a request scope') && !globalForDb.keepAliveWarned) {
      globalForDb.keepAliveWarned = true;
      log('warn', 'db_keepalive_unavailable', { error: message });
    }
  }
}

export function db(): postgres.Sql {
  if (!globalForDb.sql) {
    globalForDb.sql = postgres(env().DATABASE_URL, {
      prepare: false,
      max: env().NODE_ENV === 'production' ? 2 : 10,
      idle_timeout: IDLE_TIMEOUT_SECONDS,
      types: {
        date: { to: 1082, from: [1082], serialize: (value: string) => value, parse: (value: string) => value },
      },
    });
  }
  keepInstanceAliveUntilIdle();
  return globalForDb.sql;
}

export type Tx = postgres.TransactionSql;
export type Sql = postgres.Sql | postgres.TransactionSql;
