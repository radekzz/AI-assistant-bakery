/**
 * Production Planner: deterministic, event-driven worker (no LLM). Every recalculation rebuilds a day's plan from current
 * database state, never by adding or subtracting event payload values, so re-processing an event (at-least-once delivery)
 * always converges to the same correct plan.
 * - recalculateDay(date, settings, now?): rebuilds the automatic part of one day's plan; returns 'updated', 'closed' or 'skipped_closed_day'.
 * - horizonDates(settings, now): days in the reservation horizon, including today for the final close.
 * - closeDuePlans(now?): freezes plans whose reservation cutoff has passed (5-minute cron, because with the closing-time cutoff
 *   the plan must freeze in the evening, not at the midnight run); idempotent, closed plans are skipped.
 * - datesForEvent(event, settings, now): which days an event affects (a moved reservation affects both the old and new day).
 * - handleProductionEvent(event, now?): event consumer; idempotent twice over (processed_events + pure recalculation).
 * - setManualAdjustment(date, productId, adjustment): owner's explicit correction, stored separately from the automatic quantity.
 * - getPlan(date): plan view with lines for the admin. requestRecalculation(dates, reason): asks the planner via the event bus.
 * Notes:
 * - The production_plans row lock serializes recalculations of a day; in READ COMMITTED the later lock holder also reads newer
 *   data, so an older calculation never overwrites a newer one. Lock order is always plan row first, then its lines.
 * - After the cutoff a plan is frozen (only manual adjustments change it). The closing calculation still counts reservations
 *   cancelled after the cutoff (the bread is being baked). Inactive products with reservations are baked for those only;
 *   unplanned products lose their lines unless they have a manual adjustment (then the automatic part is reset to zero).
 */
import 'server-only';
import { db } from '@/lib/db';
import { log } from '@/lib/log';
import { addDays, localDateOf } from '@/lib/time';
import { enqueueEvent } from '@/events/outbox';
import { publishAfterCommit } from '@/events/publisher';
import type { DomainEvent, ProductionEventType } from '@/events/definitions';
import { getBakerySettings } from '@/modules/settings/repository';
import type { BakerySettings } from '@/modules/settings/types';
import { hoursFor, isCutoffPassed, reservationCutoff } from '@/modules/reservations/rules';
import { calculatePlanLine } from './calculate';

export const PLANNER_CONSUMER = 'production-planner';

export type RecalculationOutcome = 'updated' | 'closed' | 'skipped_closed_day';

export async function recalculateDay(date: string, settings: BakerySettings, now = new Date()): Promise<RecalculationOutcome> {
  if (!hoursFor(date, settings)) return 'skipped_closed_day';

  const result = await db().begin(async (sql) => {
    await sql`insert into production_plans (plan_date) values (${date}) on conflict do nothing`;
    const [plan] = await sql<{ version: number; closed_at: Date | null }[]>`
      select version::int, closed_at from production_plans where plan_date = ${date} for update`;
    if (plan.closed_at) return { outcome: 'closed' as const, eventId: null };

    const closing = isCutoffPassed(date, settings, now);
    const cutoff = reservationCutoff(date, settings);

    const lines = await sql<{
      product_id: string;
      daily_capacity: number;
      buffer_type: 'fixed' | 'percentage';
      buffer_value: number;
      buffer_minimum: number;
      reserved: number;
      plannable: boolean;
    }[]>`
      select p.id as product_id, p.daily_capacity, p.buffer_type, p.buffer_value, p.buffer_minimum,
             coalesce(res.reserved, 0)::int as reserved,
             (p.is_active and p.archived_at is null) as plannable
      from products p
      left join (
        select ri.product_id, sum(ri.quantity) as reserved
        from reservation_items ri join reservations r on r.id = ri.reservation_id
        where r.pickup_date = ${date}
          and (r.status <> 'cancelled' or (${closing} and r.cancelled_at >= ${cutoff}))
        group by ri.product_id
      ) res on res.product_id = p.id
      where (p.is_active and p.archived_at is null) or res.reserved > 0`;

    const planned = lines.map((line) => {
      const calc = calculatePlanLine({
        reserved: line.reserved,
        capacity: line.daily_capacity,
        buffer: line.plannable
          ? { type: line.buffer_type, value: line.buffer_value, minimumQuantity: line.buffer_minimum }
          : { type: 'fixed', value: 0, minimumQuantity: 0 },
      });
      return { productId: line.product_id, ...calc };
    });

    const plannedIds = planned.map((p) => p.productId);
    await sql`
      delete from production_plan_items
      where plan_date = ${date} and manual_adjustment = 0 and not (product_id = any(${plannedIds}::uuid[]))`;
    await sql`
      update production_plan_items
      set reserved_quantity = 0, calculated_buffer = 0, applied_buffer = 0, auto_quantity = 0, capacity_limited = false, updated_at = now()
      where plan_date = ${date} and not (product_id = any(${plannedIds}::uuid[]))`;

    if (planned.length > 0) {
      await sql`
        insert into production_plan_items ${sql(
          planned.map((p) => ({
            plan_date: date,
            product_id: p.productId,
            reserved_quantity: p.reserved,
            calculated_buffer: p.calculatedBuffer,
            applied_buffer: p.appliedBuffer,
            capacity: p.capacity,
            auto_quantity: p.autoQuantity,
            capacity_limited: p.capacityLimited,
          })),
        )}
        on conflict (plan_date, product_id) do update set
          reserved_quantity = excluded.reserved_quantity,
          calculated_buffer = excluded.calculated_buffer,
          applied_buffer = excluded.applied_buffer,
          capacity = excluded.capacity,
          auto_quantity = excluded.auto_quantity,
          capacity_limited = excluded.capacity_limited,
          updated_at = now()`;
    }

    const [updated] = await sql<{ version: number }[]>`
      update production_plans set version = version + 1, recalculated_at = now(),
             closed_at = ${closing ? sql`now()` : null}
      where plan_date = ${date}
      returning version::int`;
    const eventId = await enqueueEvent(sql, 'production.plan.updated', { planDate: date, version: updated.version });
    return { outcome: closing ? ('closed' as const) : ('updated' as const), eventId };
  });

  if (result.eventId) await publishAfterCommit([result.eventId]);
  return result.outcome;
}

export function horizonDates(settings: BakerySettings, now: Date): string[] {
  const today = localDateOf(now, settings.timezone);
  return Array.from({ length: settings.maxDaysAhead + 1 }, (_, i) => addDays(today, i));
}

export async function closeDuePlans(now = new Date()): Promise<string[]> {
  const settings = await getBakerySettings();
  const due = horizonDates(settings, now).filter((date) => hoursFor(date, settings) && isCutoffPassed(date, settings, now));
  if (due.length === 0) return [];
  const open = await db()<{ plan_date: string }[]>`
    select d::date::text as plan_date from unnest(${due}::date[]) d
    where not exists (select 1 from production_plans p where p.plan_date = d and p.closed_at is not null)`;
  const closed: string[] = [];
  for (const { plan_date } of open) {
    if ((await recalculateDay(plan_date, settings, now)) === 'closed') closed.push(plan_date);
  }
  if (closed.length) log('info', 'production_plans_closed', { dates: closed });
  return closed;
}

export function datesForEvent(event: Pick<DomainEvent<ProductionEventType>, 'type' | 'payload'>, settings: BakerySettings, now: Date): string[] {
  switch (event.type) {
    case 'reservation.created':
    case 'reservation.cancelled':
      return [(event.payload as { pickupDate: string }).pickupDate];
    case 'reservation.updated': {
      const payload = event.payload as { pickupDate: string; previousPickupDate: string | null };
      return payload.previousPickupDate ? [payload.previousPickupDate, payload.pickupDate] : [payload.pickupDate];
    }
    case 'production.recalculation.requested': {
      const payload = event.payload as { dates: string[] | null };
      return payload.dates ?? horizonDates(settings, now);
    }
    case 'product.updated':
    case 'production.buffer.updated':
    case 'production.capacity.updated':
    case 'day.started':
      return horizonDates(settings, now);
  }
}

export async function handleProductionEvent(
  event: Pick<DomainEvent<ProductionEventType>, 'id' | 'type' | 'payload'>,
  now = new Date(),
): Promise<{ skipped: boolean; dates: Record<string, RecalculationOutcome> }> {
  const sql = db();
  const [seen] = await sql`select 1 from processed_events where event_id = ${event.id} and consumer = ${PLANNER_CONSUMER}`;
  if (seen) return { skipped: true, dates: {} };

  const settings = await getBakerySettings();
  const dates = [...new Set(datesForEvent(event, settings, now))].sort();
  const outcomes: Record<string, RecalculationOutcome> = {};
  for (const date of dates) outcomes[date] = await recalculateDay(date, settings, now);

  await sql`insert into processed_events (event_id, consumer) values (${event.id}, ${PLANNER_CONSUMER}) on conflict do nothing`;
  log('info', 'production_recalculated', { eventId: event.id, type: event.type, outcomes });
  return { skipped: false, dates: outcomes };
}

export async function setManualAdjustment(date: string, productId: string, adjustment: number): Promise<void> {
  const eventId = await db().begin(async (sql) => {
    await sql`select 1 from production_plans where plan_date = ${date} for update`;
    const result = await sql`
      update production_plan_items set manual_adjustment = ${adjustment}, updated_at = now()
      where plan_date = ${date} and product_id = ${productId}`;
    if (result.count === 0) throw new Error('Plan line not found');
    const [plan] = await sql<{ version: number }[]>`
      update production_plans set version = version + 1 where plan_date = ${date} returning version::int`;
    return enqueueEvent(sql, 'production.plan.updated', { planDate: date, version: plan.version });
  });
  await publishAfterCommit([eventId]);
}

export interface PlanView {
  date: string;
  exists: boolean;
  recalculatedAt: Date | null;
  closedAt: Date | null;
  lines: {
    productId: string;
    productName: string;
    reserved: number;
    calculatedBuffer: number;
    appliedBuffer: number;
    autoQuantity: number;
    manualAdjustment: number;
    finalQuantity: number;
    capacity: number;
    capacityLimited: boolean;
  }[];
}

export async function getPlan(date: string): Promise<PlanView> {
  const sql = db();
  const [plan] = await sql<{ recalculated_at: Date | null; closed_at: Date | null }[]>`
    select recalculated_at, closed_at from production_plans where plan_date = ${date}`;
  const lines = await sql<{
    product_id: string;
    product_name: string;
    reserved_quantity: number;
    calculated_buffer: number;
    applied_buffer: number;
    auto_quantity: number;
    manual_adjustment: number;
    final_quantity: number;
    capacity: number;
    capacity_limited: boolean;
  }[]>`
    select i.product_id, p.name as product_name, i.reserved_quantity, i.calculated_buffer, i.applied_buffer, i.auto_quantity,
           i.manual_adjustment, i.final_quantity, i.capacity, i.capacity_limited
    from production_plan_items i join products p on p.id = i.product_id
    where i.plan_date = ${date}
    order by p.sort_order, p.name`;
  return {
    date,
    exists: Boolean(plan),
    recalculatedAt: plan?.recalculated_at ?? null,
    closedAt: plan?.closed_at ?? null,
    lines: lines.map((l) => ({
      productId: l.product_id,
      productName: l.product_name,
      reserved: l.reserved_quantity,
      calculatedBuffer: l.calculated_buffer,
      appliedBuffer: l.applied_buffer,
      autoQuantity: l.auto_quantity,
      manualAdjustment: l.manual_adjustment,
      finalQuantity: l.final_quantity,
      capacity: l.capacity,
      capacityLimited: l.capacity_limited,
    })),
  };
}

export async function requestRecalculation(dates: string[] | null, reason: string): Promise<void> {
  const eventId = await enqueueEvent(db(), 'production.recalculation.requested', { dates, reason });
  await publishAfterCommit([eventId]);
}
