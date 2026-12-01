/**
 * Integration tests of bilingual data: product translations are persisted on create and update (left out = kept,
 * empty = cleared) and localizeProduct falls back to Czech; day availability returns product texts and the closed-day
 * reason in the requested language; reservations store their locale (default 'cs'); domain errors from the reservation
 * service (unavailable product, capacity shortage, validation) resolve to Czech by default and to English on request.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { AppError, toErrorResult } from '@/lib/errors';
import { createProduct, getProduct, setProductArchived, updateProduct } from '@/modules/products/repository';
import { localizeProduct, productInputSchema } from '@/modules/products/types';
import { getDayAvailability } from '@/modules/reservations/availability';
import { createReservation } from '@/modules/reservations/service';
import { openDate, PRODUCT, reservationInput, resetDatabase } from './helpers';

const failure = async (promise: Promise<unknown>): Promise<AppError> => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error('expected an AppError');
};

const input = (overrides: Record<string, unknown> = {}) =>
  productInputSchema.parse({
    name: 'Vánočka',
    description: 'Sváteční pečivo.',
    priceMinor: 12900,
    imageUrl: '',
    ingredients: 'mouka, máslo',
    isActive: true,
    dailyCapacity: 20,
    bufferType: 'fixed',
    bufferValue: 0,
    bufferMinimum: 0,
    ...overrides,
  });

describe('product translations', () => {
  beforeEach(resetDatabase);

  it('persists translations on create and update', async () => {
    const id = await createProduct(input({ translations: { en: { name: ' Christmas bread ', description: '' } } }));
    const created = (await getProduct(id))!;
    expect(created.translations).toEqual({ en: { name: 'Christmas bread' } });
    expect(localizeProduct(created, 'en')).toEqual({ name: 'Christmas bread', description: 'Sváteční pečivo.', ingredients: 'mouka, máslo' });

    await updateProduct(id, input({ priceMinor: 13900 }));
    expect((await getProduct(id))!.translations).toEqual({ en: { name: 'Christmas bread' } });

    await updateProduct(id, input({ translations: { en: { name: 'Braided bread', ingredients: 'flour, butter' } } }));
    expect((await getProduct(id))!.translations).toEqual({ en: { name: 'Braided bread', ingredients: 'flour, butter' } });

    await updateProduct(id, input({ translations: { en: { name: '  ' } } }));
    const cleared = (await getProduct(id))!;
    expect(cleared.translations).toEqual({});
    expect(localizeProduct(cleared, 'en').name).toBe('Vánočka');
  });

  it('stores an empty object when created without translations', async () => {
    const id = await createProduct(input());
    const [row] = await db()<{ translations: unknown }[]>`select translations from products where id = ${id}`;
    expect(row.translations).toEqual({});
  });
});

describe('availability and reservations per language', () => {
  beforeEach(resetDatabase);

  it('returns product texts and reasons in the requested language', async () => {
    const date = await openDate(1);
    const czech = await getDayAvailability(date);
    const english = await getDayAvailability(date, new Date(), null, 'en');
    expect(czech.products.find((p) => p.id === PRODUCT.roll)?.name).toBe('Rohlík');
    expect(english.products.find((p) => p.id === PRODUCT.roll)?.name).toBe('Bread roll');

    await db()`update bakery_settings set closed_dates = array[${date}]::date[]`;
    expect((await getDayAvailability(date)).reason).toBe('V tento den má pekárna zavřeno.');
    expect((await getDayAvailability(date, new Date(), null, 'en')).reason).toBe('The bakery is closed on this day.');
  });

  it('stores the reservation locale, Czech by default', async () => {
    const date = await openDate(1);
    const czech = await createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 1 }]));
    const english = await createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 1 }], { locale: 'en' }));
    expect(czech.reservation.locale).toBe('cs');
    expect(english.reservation.locale).toBe('en');
    const [row] = await db()<{ locale: string }[]>`select locale from reservations where id = ${english.reservation.id}`;
    expect(row.locale).toBe('en');
  });

  it('resolves reservation errors to Czech by default and to English on request', async () => {
    const date = await openDate(1);
    const shortage = await failure(createReservation('online', reservationInput(date, [{ productId: PRODUCT.sourdough, quantity: 81 }])));
    expect(shortage.code).toBe('CAPACITY_EXCEEDED');
    expect(toErrorResult(shortage).error.message).toBe('Požadované množství už nemáme k dispozici (Kváskový chléb: k dispozici 80 ks).');
    expect(toErrorResult(shortage, 'en').error.message).toBe('The requested quantity is no longer available (Sourdough bread: 80 available).');

    await setProductArchived(PRODUCT.roll, true);
    const unavailable = await failure(createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 1 }])));
    expect(toErrorResult(unavailable).error.message).toBe('Rohlík teď nelze rezervovat.');
    expect(toErrorResult(unavailable, 'en').error.message).toBe('Bread roll cannot be reserved right now.');

    const phone = await failure(createReservation('online', reservationInput(date, [{ productId: PRODUCT.croissant, quantity: 1 }], { customerPhone: '123456789x' })));
    expect(toErrorResult(phone, 'en').error.message).toBe('Enter a valid phone number.');

    const invalid = await failure(createReservation('online', reservationInput(date, [], { locale: 'en' })));
    expect(invalid.details?.issues).toEqual(['items: Select at least one product.']);
  });
});
