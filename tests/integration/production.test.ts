/**
 * Integration tests of the production planner and the transactional outbox.
 * Planner: recalculation after reservations (fixed, percentage and minimum buffers), idempotent
 * event processing (even without the dedupe record the absolute recalculation converges), moving a
 * reservation recalculates both dates, capacity shortage reduces the buffer and flags the line,
 * product buffer changes, manual adjustment kept across recalculations, plan frozen after the
 * cutoff and closed automatically once the cutoff (previous closing time) passes (idempotently;
 * the closing calculation still counts reservations cancelled after the cutoff), reset of manually
 * adjusted lines whose product is no longer planned, no deadlocks between reservations and
 * recalculations of a fresh day (plan line inserts with FK checks vs. product locks), and
 * serialized concurrent recalculations.
 * Outbox: events survive a failed publish and are republished (the outbox id is the Inngest event
 * id, so duplicates are de-duplicated); no event is created when the transaction fails.
 * deliver(type) feeds all outbox events of the type to the planner, as Inngest would.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { publishOutbox } from '@/events/publisher';
import { inngest } from '@/events/inngest';
import { closeDuePlans, getPlan, handleProductionEvent, recalculateDay, setManualAdjustment } from '@/modules/production/planner';
import { reservationCutoff } from '@/modules/reservations/rules';
import { getProduct, updateProduct } from '@/modules/products/repository';
import { createReservation, updateReservation } from '@/modules/reservations/service';
import { getBakerySettings } from '@/modules/settings/repository';
import { outbox, openDate, PRODUCT, reservationInput, resetDatabase } from './helpers';

const line = async (date: string, productId: string) => (await getPlan(date)).lines.find((l) => l.productId === productId)!;

async function deliver(type: string) {
  for (const event of await outbox(type)) {
    await handleProductionEvent({ id: event.id, type: event.type as never, payload: event.payload as never });
  }
}

describe('production planner', () => {
  beforeEach(resetDatabase);

  it('recalculates the plan after a reservation (fixed, percentage and minimum buffers)', async () => {
    const date = await openDate(1);
    await createReservation('online', reservationInput(date, [{ productId: PRODUCT.sourdough, quantity: 30 }, { productId: PRODUCT.roll, quantity: 150 }, { productId: PRODUCT.croissant, quantity: 20 }]));
    await deliver('reservation.created');

    expect(await line(date, PRODUCT.sourdough)).toMatchObject({ reserved: 30, appliedBuffer: 15, finalQuantity: 45 });
    expect(await line(date, PRODUCT.roll)).toMatchObject({ reserved: 150, appliedBuffer: 60, finalQuantity: 210 });
    expect(await line(date, PRODUCT.croissant)).toMatchObject({ reserved: 20, appliedBuffer: 10, finalQuantity: 30 });
    expect(await line(date, PRODUCT.baguette)).toMatchObject({ reserved: 0, appliedBuffer: 5, finalQuantity: 5 });
    expect((await getPlan(date)).recalculatedAt).not.toBeNull();
    expect(await outbox('production.plan.updated')).toHaveLength(1);
  });

  it('processing the same event twice does not change the result', async () => {
    const date = await openDate(1);
    await createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 100 }]));
    const [event] = await outbox('reservation.created');
    const first = await handleProductionEvent({ id: event.id, type: 'reservation.created', payload: event.payload as never });
    const before = await getPlan(date);
    const second = await handleProductionEvent({ id: event.id, type: 'reservation.created', payload: event.payload as never });
    expect(first.skipped).toBe(false);
    expect(second.skipped).toBe(true);
    expect((await getPlan(date)).lines).toEqual(before.lines);
    await recalculateDay(date, await getBakerySettings());
    expect((await getPlan(date)).lines).toEqual(before.lines);
  });

  it('recalculates both the original and the new date when a reservation moves', async () => {
    const [d1, d2] = [await openDate(1), await openDate(2)];
    const { reservation } = await createReservation('online', reservationInput(d1, [{ productId: PRODUCT.sourdough, quantity: 20 }]));
    await deliver('reservation.created');
    await updateReservation(reservation.id, { pickupDate: d2, pickupTime: '08:00', items: [{ productId: PRODUCT.sourdough, quantity: 20 }] });
    await deliver('reservation.updated');
    expect((await line(d1, PRODUCT.sourdough)).reserved).toBe(0);
    expect((await line(d2, PRODUCT.sourdough)).reserved).toBe(20);
  });

  it('reduces the buffer and flags the line when capacity is short', async () => {
    const date = await openDate(1);
    await createReservation('online', reservationInput(date, [{ productId: PRODUCT.sourdough, quantity: 75 }]));
    await deliver('reservation.created');
    expect(await line(date, PRODUCT.sourdough)).toMatchObject({ reserved: 75, calculatedBuffer: 15, appliedBuffer: 5, finalQuantity: 80, capacityLimited: true });
  });

  it('reacts to buffer changes from product settings', async () => {
    const date = await openDate(1);
    await createReservation('online', reservationInput(date, [{ productId: PRODUCT.sourdough, quantity: 10 }]));
    await deliver('reservation.created');
    const product = (await getProduct(PRODUCT.sourdough))!;
    await updateProduct(PRODUCT.sourdough, { ...product, bufferType: 'percentage', bufferValue: 50, bufferMinimum: 2 });
    expect(await outbox('production.buffer.updated')).toHaveLength(1);
    await deliver('production.buffer.updated');
    expect(await line(date, PRODUCT.sourdough)).toMatchObject({ reserved: 10, appliedBuffer: 5, finalQuantity: 15 });
  });

  it('keeps the manual adjustment across automatic recalculations', async () => {
    const date = await openDate(1);
    await createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 100 }]));
    await deliver('reservation.created');
    await setManualAdjustment(date, PRODUCT.roll, 20);
    await createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 50 }]));
    await deliver('reservation.created');
    expect(await line(date, PRODUCT.roll)).toMatchObject({ reserved: 150, autoQuantity: 210, manualAdjustment: 20, finalQuantity: 230 });
  });

  it('freezes the plan after the cutoff; collecting does not reduce it', async () => {
    const date = await openDate(1);
    const { reservation } = await createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 100 }]));
    await deliver('reservation.created');
    const settings = await getBakerySettings();
    const afterCutoff = new Date(new Date(`${date}T12:00:00Z`).getTime());
    expect(await recalculateDay(date, settings, afterCutoff)).toBe('closed');
    expect((await getPlan(date)).closedAt).not.toBeNull();

    await db()`update reservations set status = 'collected' where id = ${reservation.id}`;
    await db()`update products set buffer_value = 0, buffer_minimum = 0 where id = ${PRODUCT.roll}`;
    expect(await recalculateDay(date, settings, afterCutoff)).toBe('closed');
    expect((await line(date, PRODUCT.roll)).finalQuantity).toBe(150);
  });

  it('closes the plan automatically once the cutoff (previous closing time) has passed', async () => {
    const date = await openDate(1);
    await createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 30 }]));
    await deliver('reservation.created');
    const settings = await getBakerySettings();
    expect(settings.cutoffMode).toBe('previous_closing');
    const cutoff = reservationCutoff(date, settings);

    expect(await closeDuePlans(new Date(cutoff.getTime() - 60_000))).not.toContain(date);
    expect((await getPlan(date)).closedAt).toBeNull();

    expect(await closeDuePlans(new Date(cutoff.getTime() + 60_000))).toContain(date);
    expect((await getPlan(date)).closedAt).not.toBeNull();
    expect(await closeDuePlans(new Date(cutoff.getTime() + 120_000))).not.toContain(date);
  });

  it('the closing calculation still counts reservations cancelled after the cutoff', async () => {
    const date = await openDate(1);
    const { reservation } = await createReservation('online', reservationInput(date, [{ productId: PRODUCT.sourdough, quantity: 20 }]));
    const settings = await getBakerySettings();
    const afterCutoff = new Date(`${date}T12:00:00Z`);
    await db()`update reservations set status = 'cancelled', cancelled_at = ${afterCutoff} where id = ${reservation.id}`;
    await recalculateDay(date, settings, afterCutoff);
    expect(await line(date, PRODUCT.sourdough)).toMatchObject({ reserved: 20, finalQuantity: 35 });
  });

  it('resets the automatic part of a manually adjusted line when the product is no longer planned', async () => {
    const date = await openDate(1);
    await createReservation('online', reservationInput(date, [{ productId: PRODUCT.baguette, quantity: 4 }]));
    await deliver('reservation.created');
    await setManualAdjustment(date, PRODUCT.baguette, 2);
    await db()`delete from reservation_items where product_id = ${PRODUCT.baguette}`;
    await db()`update products set is_active = false where id = ${PRODUCT.baguette}`;
    await recalculateDay(date, await getBakerySettings());
    expect(await line(date, PRODUCT.baguette)).toMatchObject({ reserved: 0, autoQuantity: 0, manualAdjustment: 2, finalQuantity: 2 });
  });

  it('runs reservations and plan recalculations of the same day concurrently without deadlocks', async () => {
    const date = await openDate(1);
    const settings = await getBakerySettings();
    const results = await Promise.allSettled([
      ...Array.from({ length: 6 }, () => createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 1 }, { productId: PRODUCT.sourdough, quantity: 1 }]))),
      ...Array.from({ length: 4 }, () => recalculateDay(date, settings)),
    ]);
    expect(results.filter((r) => r.status === 'rejected').map((r) => String((r as PromiseRejectedResult).reason))).toEqual([]);
    await recalculateDay(date, settings);
    expect((await line(date, PRODUCT.roll)).reserved).toBe(6);
  });

  it('serializes concurrent recalculations of the same day', async () => {
    const date = await openDate(1);
    await createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 40 }]));
    const settings = await getBakerySettings();
    await Promise.all(Array.from({ length: 5 }, () => recalculateDay(date, settings)));
    const [{ version }] = await db()<{ version: number }[]>`select version::int from production_plans where plan_date = ${date}`;
    expect(version).toBe(5);
    expect((await line(date, PRODUCT.roll)).finalQuantity).toBe(90);
  });
});

describe('transactional outbox', () => {
  beforeEach(resetDatabase);

  it('keeps events when publishing fails and republishes them later', async () => {
    const send = vi.mocked(inngest.send);
    send.mockRejectedValueOnce(new Error('Inngest down'));
    const date = await openDate(1);
    await createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 1 }]));

    const [pending] = await outbox('reservation.created');
    expect(pending.published_at).toBeNull();

    const result = await publishOutbox();
    expect(result.published).toBeGreaterThanOrEqual(1);
    const [published] = await outbox('reservation.created');
    expect(published.published_at).not.toBeNull();
    expect(send.mock.calls.at(-1)?.[0]).toEqual(expect.arrayContaining([expect.objectContaining({ id: pending.id, name: 'reservation.created' })]));
  });

  it('does not create an event when the transaction fails', async () => {
    const date = await openDate(1);
    await db()`update products set daily_capacity = 1 where id = ${PRODUCT.roll}`;
    await expect(createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 5 }]))).rejects.toThrow();
    expect(await outbox()).toHaveLength(0);
  });
});
