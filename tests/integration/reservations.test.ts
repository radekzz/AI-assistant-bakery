/**
 * Integration tests of the reservation service: creation with server-side price, price snapshot and
 * outbox event in one transaction (no personal data in the event payload), idempotency keys
 * (duplicates, reuse for a different request or the voice namespace), price snapshot kept on price
 * change (existing lines keep the old price, new lines use the current one), capacity limits incl.
 * concurrent reservations, server-side validation for every channel, moving to another date,
 * optimistic version check, idempotent cancel freeing capacity, collected / no-show only from
 * confirmed, lookup by code plus contact, capacity decrease below confirmed reservations refused,
 * archived products readable in existing reservations, contact rules (online needs an e-mail even
 * with a phone, voice needs a phone), and refusal for days whose production plan is closed.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { updateProduct, getProduct } from '@/modules/products/repository';
import {
  cancelReservation,
  createReservation,
  findReservationByCodeAndContact,
  findReservationByCodeAndPhone,
  getReservationByAccessToken,
  markReservationStatus,
  updateReservation,
} from '@/modules/reservations/service';
import { outbox, openDate, PRODUCT, reservationInput, resetDatabase, sentEvents } from './helpers';

const errorCode = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return null;
  } catch (error) {
    return error instanceof AppError ? error.code : String(error);
  }
};

describe('reservation service', () => {
  beforeEach(resetDatabase);

  it('creates a reservation with server-side price, snapshot and outbox event in one transaction', async () => {
    const date = await openDate(1);
    const { reservation, accessToken, replayed } = await createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 10 }, { productId: PRODUCT.sourdough, quantity: 1 }]));

    expect(replayed).toBe(false);
    expect(reservation.totalMinor).toBe(10 * 400 + 8900);
    expect(reservation.customerPhone).toBe('+420777000111');
    expect(reservation.code).toMatch(/^[A-Z0-9]{6}$/);

    const events = await outbox('reservation.created');
    expect(events).toHaveLength(1);
    expect(events[0].payload).toEqual({ reservationId: reservation.id, pickupDate: date });
    expect(events[0].published_at).not.toBeNull();
    expect(JSON.stringify(events[0].payload)).not.toContain('777');
    expect(sentEvents().map((e) => e.id)).toContain(events[0].id);

    expect((await getReservationByAccessToken(accessToken))?.id).toBe(reservation.id);
  });

  it('is idempotent for duplicate submissions', async () => {
    const date = await openDate(1);
    const input = reservationInput(date, [{ productId: PRODUCT.roll, quantity: 5 }]);
    const first = await createReservation('online', input);
    const second = await createReservation('online', input);
    expect(second.reservation.id).toBe(first.reservation.id);
    expect(second.replayed).toBe(true);
    expect(second.accessToken).toBe(first.accessToken);
    const [{ count }] = await db()<{ count: number }[]>`select count(*)::int as count from reservations`;
    expect(count).toBe(1);
  });

  it('rejects reusing an idempotency key for a different request or the voice namespace', async () => {
    const date = await openDate(1);
    const input = reservationInput(date, [{ productId: PRODUCT.roll, quantity: 5 }]);
    await createReservation('online', input);
    expect(await errorCode(createReservation('online', { ...input, customerPhone: '602000000' }))).toBe('CONFLICT');
    expect(await errorCode(createReservation('online', { ...input, idempotencyKey: 'voice:some-session:abc' }))).toBe('VALIDATION_ERROR');
  });

  it('keeps the price snapshot when the product price changes', async () => {
    const date = await openDate(1);
    const { reservation } = await createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 10 }]));
    const product = (await getProduct(PRODUCT.roll))!;
    await updateProduct(PRODUCT.roll, { ...product, priceMinor: 900, imageUrl: product.imageUrl });

    const updated = await updateReservation(reservation.id, { pickupDate: date, pickupTime: '09:00', items: [{ productId: PRODUCT.roll, quantity: 20 }, { productId: PRODUCT.baguette, quantity: 1 }] });
    expect(updated.totalMinor).toBe(20 * 400 + 3500);
  });

  it('rejects quantities above capacity with a clear error', async () => {
    const date = await openDate(1);
    await createReservation('online', reservationInput(date, [{ productId: PRODUCT.sourdough, quantity: 70 }]));
    expect(await errorCode(createReservation('online', reservationInput(date, [{ productId: PRODUCT.sourdough, quantity: 11 }])))).toBe('CAPACITY_EXCEEDED');
    expect(await errorCode(createReservation('online', reservationInput(date, [{ productId: PRODUCT.sourdough, quantity: 10 }])))).toBeNull();
  });

  it('never exceeds capacity under concurrent reservations', async () => {
    const date = await openDate(1);
    await db()`update products set daily_capacity = 10 where id = ${PRODUCT.croissant}`;
    const attempts = await Promise.allSettled(
      Array.from({ length: 6 }, () => createReservation('online', reservationInput(date, [{ productId: PRODUCT.croissant, quantity: 3 }]))),
    );
    expect(attempts.filter((a) => a.status === 'fulfilled')).toHaveLength(3);
    const [{ reserved }] = await db()<{ reserved: number }[]>`
      select coalesce(sum(quantity), 0)::int as reserved from reservation_items where product_id = ${PRODUCT.croissant}`;
    expect(reserved).toBe(9);
  });

  it('validates input on the server for every channel', async () => {
    const date = await openDate(1);
    expect(await errorCode(createReservation('voice', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 0 }])))).toBe('VALIDATION_ERROR');
    expect(await errorCode(createReservation('voice', reservationInput(date, [{ productId: 'not-a-uuid', quantity: 1 }])))).toBe('VALIDATION_ERROR');
    expect(await errorCode(createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 1 }], { pickupTime: '05:00' })))).toBe('INVALID_PICKUP_TIME');
    expect(await errorCode(createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 1 }], { customerPhone: '123456789x' })))).toBe('VALIDATION_ERROR');
  });

  it('moves a reservation to another date and reports both dates', async () => {
    const [d1, d2] = [await openDate(1), await openDate(2)];
    const { reservation } = await createReservation('online', reservationInput(d1, [{ productId: PRODUCT.roll, quantity: 10 }]));
    const updated = await updateReservation(reservation.id, { pickupDate: d2, pickupTime: '10:00', items: [{ productId: PRODUCT.roll, quantity: 12 }] });
    expect(updated.pickupDate).toBe(d2);
    expect(updated.version).toBe(2);
    const [event] = await outbox('reservation.updated');
    expect(event.payload).toEqual({ reservationId: reservation.id, pickupDate: d2, previousPickupDate: d1 });
  });

  it('rejects stale updates (optimistic version check)', async () => {
    const date = await openDate(1);
    const { reservation } = await createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 10 }]));
    await updateReservation(reservation.id, { pickupDate: date, pickupTime: '10:00', items: [{ productId: PRODUCT.roll, quantity: 11 }], expectedVersion: 1 });
    expect(await errorCode(updateReservation(reservation.id, { pickupDate: date, pickupTime: '10:00', items: [{ productId: PRODUCT.roll, quantity: 12 }], expectedVersion: 1 }))).toBe('CONFLICT');
  });

  it('cancels idempotently and frees capacity', async () => {
    const date = await openDate(1);
    const { reservation } = await createReservation('online', reservationInput(date, [{ productId: PRODUCT.sourdough, quantity: 80 }]));
    await cancelReservation(reservation.id, { kind: 'customer', channel: 'online' });
    await cancelReservation(reservation.id, { kind: 'customer', channel: 'online' });
    expect(await outbox('reservation.cancelled')).toHaveLength(1);
    expect(await errorCode(createReservation('online', reservationInput(date, [{ productId: PRODUCT.sourdough, quantity: 80 }])))).toBeNull();
    expect(await errorCode(updateReservation(reservation.id, { pickupDate: date, pickupTime: '10:00', items: [{ productId: PRODUCT.roll, quantity: 1 }] }))).toBe(
      'RESERVATION_NOT_MODIFIABLE',
    );
  });

  it('supports collected / no-show only from confirmed', async () => {
    const date = await openDate(1);
    const { reservation } = await createReservation('manual', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 2 }]));
    expect((await markReservationStatus(reservation.id, 'collected')).status).toBe('collected');
    expect(await errorCode(markReservationStatus(reservation.id, 'no_show'))).toBe('INVALID_STATUS_TRANSITION');
  });

  it('requires both code and phone to find a reservation', async () => {
    const date = await openDate(1);
    const { reservation } = await createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 2 }]));
    expect((await findReservationByCodeAndPhone(reservation.code, '+420 777 000 111'))?.id).toBe(reservation.id);
    expect(await findReservationByCodeAndPhone(reservation.code, '777000112')).toBeNull();
    expect(await getReservationByAccessToken('x'.repeat(43))).toBeNull();
  });

  it('refuses a capacity decrease below confirmed reservations', async () => {
    const date = await openDate(1);
    await createReservation('online', reservationInput(date, [{ productId: PRODUCT.sourdough, quantity: 50 }]));
    const product = (await getProduct(PRODUCT.sourdough))!;
    expect(await errorCode(updateProduct(PRODUCT.sourdough, { ...product, dailyCapacity: 40 }))).toBe('CAPACITY_BELOW_RESERVED');
    expect(await errorCode(updateProduct(PRODUCT.sourdough, { ...product, dailyCapacity: 50 }))).toBeNull();
  });

  it('keeps archived products readable in existing reservations', async () => {
    const date = await openDate(1);
    const { reservation } = await createReservation('online', reservationInput(date, [{ productId: PRODUCT.baguette, quantity: 2 }]));
    await db()`update products set archived_at = now(), is_active = false where id = ${PRODUCT.baguette}`;
    const found = await findReservationByCodeAndPhone(reservation.code, '777000111');
    expect(found?.items[0].productName).toBe('Bageta');
    expect(await errorCode(createReservation('online', reservationInput(date, [{ productId: PRODUCT.baguette, quantity: 1 }])))).toBe('PRODUCT_UNAVAILABLE');
  });

  it('accepts an online reservation with e-mail and no phone, and finds it by code + e-mail', async () => {
    const date = await openDate(1);
    const { reservation } = await createReservation(
      'online',
      reservationInput(date, [{ productId: PRODUCT.roll, quantity: 2 }], { customerPhone: '', customerEmail: 'Jana@Example.cz' }),
    );
    expect(reservation.customerPhone).toBeNull();
    expect((await findReservationByCodeAndContact(reservation.code, ' jana@example.cz '))?.id).toBe(reservation.id);
    expect(await findReservationByCodeAndContact(reservation.code, 'other@example.cz')).toBeNull();
    expect(await findReservationByCodeAndContact(reservation.code, '777000111')).toBeNull();
  });

  it('requires at least one contact, and a phone for voice reservations', async () => {
    const date = await openDate(1);
    expect(await errorCode(createReservation('manual', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 1 }], { customerPhone: '', customerEmail: '' })))).toBe('VALIDATION_ERROR');
    expect(await errorCode(createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 1 }], { customerEmail: '' })))).toBe('VALIDATION_ERROR');
    expect(await errorCode(createReservation('manual', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 1 }], { customerEmail: '' })))).toBeNull();
    expect(
      await errorCode(
        createReservation('voice', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 1 }], { customerPhone: '', customerEmail: 'a@b.cz', idempotencyKey: 'voice:s:1' })),
      ),
    ).toBe('VALIDATION_ERROR');
  });

  it('refuses reservations for a day whose production plan is already closed', async () => {
    const date = await openDate(1);
    await db()`insert into production_plans (plan_date, closed_at) values (${date}, now()) on conflict (plan_date) do update set closed_at = now()`;
    expect(await errorCode(createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 1 }])))).toBe('CUTOFF_PASSED');
  });
});
