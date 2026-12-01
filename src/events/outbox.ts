/**
 * Transactional outbox.
 * - enqueueEvent(sql, type, payload, correlationId?): inserts the event into outbox_events using the given transaction and returns its id.
 *   Written in the same transaction as the business change, so an event exists if and only if the change was committed.
 */
import 'server-only';
import { randomUUID } from 'node:crypto';
import type { Sql } from '@/lib/db';
import type { EventPayloads, EventType } from './definitions';

export async function enqueueEvent<T extends EventType>(
  sql: Sql,
  type: T,
  payload: EventPayloads[T],
  correlationId: string = randomUUID(),
): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    insert into outbox_events (type, payload, correlation_id)
    values (${type}, ${sql.json(payload as never)}, ${correlationId})
    returning id
  `;
  return row.id;
}
