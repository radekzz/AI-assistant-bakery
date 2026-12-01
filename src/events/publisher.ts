/**
 * Outbox publisher to Inngest.
 * - publishOutbox({ ids?, limit? }): sends unpublished outbox events (given ids, or the oldest up to limit = 100) to Inngest,
 *   marks them published or records the error; returns { published, failed }. Safe to run concurrently (SKIP LOCKED) and
 *   repeatedly: the outbox id is the Inngest event id, so Inngest de-duplicates resends.
 * - publishAfterCommit(ids): publishes right after commit; failures are left for the recovery job. Never throws.
 */
import 'server-only';
import { db } from '@/lib/db';
import { log } from '@/lib/log';
import { inngest } from './inngest';

interface OutboxRow {
  id: string;
  type: string;
  version: number;
  payload: Record<string, unknown>;
  correlation_id: string;
  occurred_at: Date;
}

export async function publishOutbox(options: { ids?: string[]; limit?: number } = {}): Promise<{ published: number; failed: number }> {
  const limit = options.limit ?? 100;
  return db().begin(async (sql) => {
    const rows = options.ids
      ? await sql<OutboxRow[]>`
          select id, type, version, payload, correlation_id, occurred_at from outbox_events
          where published_at is null and id = any(${options.ids}::uuid[])
          for update skip locked`
      : await sql<OutboxRow[]>`
          select id, type, version, payload, correlation_id, occurred_at from outbox_events
          where published_at is null
          order by occurred_at
          limit ${limit}
          for update skip locked`;
    if (rows.length === 0) return { published: 0, failed: 0 };

    try {
      await inngest.send(
        rows.map((row) => ({
          id: row.id,
          name: row.type,
          data: { ...row.payload, _meta: { version: row.version, correlationId: row.correlation_id, occurredAt: row.occurred_at.toISOString() } },
        })),
      );
      await sql`update outbox_events set published_at = now(), attempts = attempts + 1, last_error = null where id = any(${rows.map((r) => r.id)}::uuid[])`;
      return { published: rows.length, failed: 0 };
    } catch (error) {
      const message = String(error).slice(0, 500);
      await sql`update outbox_events set attempts = attempts + 1, last_error = ${message} where id = any(${rows.map((r) => r.id)}::uuid[])`;
      log('warn', 'outbox_publish_failed', { count: rows.length, error: message });
      return { published: 0, failed: rows.length };
    }
  });
}

export async function publishAfterCommit(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    await publishOutbox({ ids });
  } catch (error) {
    log('warn', 'outbox_publish_after_commit_failed', { error: String(error) });
  }
}
