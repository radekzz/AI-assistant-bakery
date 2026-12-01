/**
 * Integration tests of database access restrictions (RLS and grants) for the Supabase Data API
 * roles: anon (public key) cannot read or write any table, authenticated non-admins see no
 * reservations and no internal tables, admins may read the realtime signal tables but not write them.
 * asRole(role, claims, query) runs a query as the given role with JWT claims inside a rolled-back
 * transaction and returns rows or { error }.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { createReservation } from '@/modules/reservations/service';
import { openDate, PRODUCT, reservationInput, resetDatabase } from './helpers';

const tables = [
  'bakery_settings',
  'products',
  'reservations',
  'reservation_items',
  'production_plans',
  'production_plan_items',
  'voice_settings',
  'voice_providers',
  'voice_sessions',
  'outbox_events',
  'processed_events',
  'rate_limits',
];

async function asRole<T>(role: 'anon' | 'authenticated', claims: Record<string, unknown>, query: string): Promise<T[] | { error: string }> {
  try {
    return await db().begin(async (sql) => {
      await sql.unsafe(`set local role ${role}`);
      await sql`select set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`;
      return (await sql.unsafe(query)) as unknown as T[];
    });
  } catch (error) {
    return { error: String((error as Error).message) };
  }
}

describe('database access restrictions (RLS and grants)', () => {
  beforeAll(async () => {
    await resetDatabase();
    await createReservation('online', reservationInput(await openDate(1), [{ productId: PRODUCT.roll, quantity: 1 }]));
  });

  it('anon (public Supabase key) cannot read or write any table', async () => {
    for (const table of tables) {
      const result = await asRole('anon', { role: 'anon' }, `select * from public.${table} limit 1`);
      expect(result, table).toMatchObject({ error: expect.stringContaining('permission denied') });
    }
    expect(await asRole('anon', { role: 'anon' }, `insert into public.products (name, price_minor, daily_capacity, buffer_type, buffer_value) values ('x', 1, 1, 'fixed', 0)`)).toMatchObject({
      error: expect.stringContaining('permission denied'),
    });
  });

  it('authenticated non-admins see no reservations and no internal tables', async () => {
    expect(await asRole('authenticated', { role: 'authenticated', app_metadata: {} }, 'select * from public.reservations')).toEqual([]);
    for (const table of ['voice_sessions', 'voice_settings', 'outbox_events', 'products']) {
      expect(await asRole('authenticated', { role: 'authenticated' }, `select * from public.${table}`)).toMatchObject({ error: expect.stringContaining('permission denied') });
    }
  });

  it('admins may read the realtime signal tables but not write them', async () => {
    const admin = { role: 'authenticated', app_metadata: { role: 'admin' } };
    expect(await asRole('authenticated', admin, 'select id from public.reservations')).toHaveLength(1);
    expect(await asRole('authenticated', admin, `update public.reservations set status = 'cancelled'`)).toMatchObject({ error: expect.stringContaining('permission denied') });
    expect(await asRole('authenticated', admin, 'select * from public.voice_sessions')).toMatchObject({ error: expect.stringContaining('permission denied') });
  });
});
