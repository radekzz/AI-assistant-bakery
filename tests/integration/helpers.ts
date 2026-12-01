/**
 * Integration test helpers.
 * - PRODUCT: seeded product IDs (sourdough, roll, croissant, baguette).
 * - resetDatabase(): truncates all tables, re-applies supabase/seed.sql, opens every day 07:00-18:00
 *   (so tests do not depend on the weekday) and clears recorded Inngest events.
 * - openDate(index = 0): the index-th bookable pickup date from the current settings.
 * - reservationInput(pickupDate, items, overrides?): valid reservation input with a unique idempotency key.
 * - sentEvents(): Inngest events recorded by tests/setup.ts.
 * - outbox(type?): outbox_events rows (optionally filtered by type) ordered by occurred_at.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { db } from '@/lib/db';
import { getBakerySettings } from '@/modules/settings/repository';
import { bookableDates } from '@/modules/reservations/rules';

export const PRODUCT = {
  sourdough: '00000000-0000-4000-8000-000000000001',
  roll: '00000000-0000-4000-8000-000000000003',
  croissant: '00000000-0000-4000-8000-000000000005',
  baguette: '00000000-0000-4000-8000-000000000006',
} as const;

const seed = readFileSync(join(process.cwd(), 'supabase', 'seed.sql'), 'utf8');

export async function resetDatabase(): Promise<void> {
  const sql = db();
  await sql.unsafe(`
    truncate product_images, reservation_items, reservations, production_plan_items, production_plans, voice_sessions,
             outbox_events, processed_events, rate_limits, voice_settings, voice_providers, products, bakery_settings cascade;
  `);
  await sql.unsafe(seed);
  await sql`update bakery_settings set opening_hours = ${sql.json(
    Object.fromEntries(['1', '2', '3', '4', '5', '6', '7'].map((d) => [d, { open: '07:00', close: '18:00' }])),
  )}, closed_dates = '{}'`;
  (globalThis as { __sentEvents?: unknown[] }).__sentEvents!.length = 0;
}

export async function openDate(index = 0): Promise<string> {
  return bookableDates(await getBakerySettings(), new Date())[index];
}

let counter = 0;
export function reservationInput(pickupDate: string, items: { productId: string; quantity: number }[], overrides: Record<string, unknown> = {}) {
  counter += 1;
  return {
    pickupDate,
    pickupTime: '08:00',
    items,
    customerName: 'Jana Testovací',
    customerPhone: '777 000 111',
    customerEmail: 'jana@example.cz',
    idempotencyKey: `test-key-${Date.now()}-${counter}-${Math.random()}`,
    ...overrides,
  };
}

export function sentEvents(): { id?: string; name: string; data: Record<string, unknown> }[] {
  return (globalThis as { __sentEvents?: { id?: string; name: string; data: Record<string, unknown> }[] }).__sentEvents!;
}

export async function outbox(type?: string) {
  const sql = db();
  return sql<{ id: string; type: string; payload: Record<string, unknown>; published_at: Date | null }[]>`
    select id, type, payload, published_at from outbox_events where ${type ?? null}::text is null or type = ${type ?? null} order by occurred_at`;
}
