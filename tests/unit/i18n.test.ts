/**
 * Unit tests of server-side translations: tx/localize round trip incl. vars and per-language vars, plain strings and
 * unknown keys passed through, cs and en catalogues with the same keys, error results in Czech (default) and English,
 * Zod messages as translatable texts, product translations in the admin input (trimmed, empty texts dropped, left out
 * = undefined), localizeProduct falling back to Czech, and locale-aware label accessors.
 */
import { describe, expect, it } from 'vitest';
import { localize, serverText, textFor, tx } from '@/i18n/server-text';
import { AppError, toErrorResult } from '@/lib/errors';
import { allergenLabel, allergenLabels, localizeProduct, productInputSchema } from '@/modules/products/types';
import { createReservationSchema, reservationSourceLabel, reservationStatusLabel, reservationStatusLabels } from '@/modules/reservations/types';
import { bakerySettingsInputSchema, weekdayLabel, weekdayLabels } from '@/modules/settings/types';

const productInput = (overrides: Record<string, unknown> = {}) => ({
  name: 'Chléb',
  priceMinor: 8900,
  imageUrl: '',
  isActive: true,
  dailyCapacity: 10,
  bufferType: 'fixed',
  bufferValue: 0,
  bufferMinimum: 0,
  ...overrides,
});

describe('tx / localize', () => {
  it('round-trips a key with and without vars', () => {
    expect(localize(tx('validation.nameRequired'), 'cs')).toBe('Zadejte jméno.');
    expect(localize(tx('validation.nameRequired'), 'en')).toBe('Enter your name.');
    expect(localize(tx('validation.mailSendFailed', { detail: 'timeout | 42' }), 'en')).toBe('Sending failed (timeout | 42)');
    expect(localize(tx('validation.emailWhen', { date: 'pondělí 7. prosince', time: '08:00' }), 'cs')).toBe('pondělí 7. prosince v 08:00');
  });

  it('uses per-language vars when a template needs them', () => {
    const text = tx('validation.productUnavailable', { name: 'Rohlík', nameEn: 'Bread roll' });
    expect(localize(text, 'cs')).toBe('Rohlík teď nelze rezervovat.');
    expect(localize(text, 'en')).toBe('Bread roll cannot be reserved right now.');
  });

  it('passes plain strings and unknown keys through', () => {
    expect(localize('Prostý text', 'en')).toBe('Prostý text');
    expect(localize('i18n:validation.doesNotExist', 'en')).toBe('i18n:validation.doesNotExist');
    expect(textFor('validation.shortageItem', 'en', { name: 'Baguette', available: 3 })).toBe('Baguette: 3 available');
  });

  it('has the same keys in both catalogues', () => {
    expect(Object.keys(serverText.en).sort()).toEqual(Object.keys(serverText.cs).sort());
    expect(Object.values(serverText.en).every((value) => value.length > 0)).toBe(true);
  });
});

describe('error results', () => {
  it('localizes default and custom messages, Czech by default', () => {
    expect(toErrorResult(new AppError('BAKERY_CLOSED')).error.message).toBe('V tento den má pekárna zavřeno.');
    expect(toErrorResult(new AppError('BAKERY_CLOSED'), 'en').error).toEqual({ code: 'BAKERY_CLOSED', message: 'The bakery is closed on this day.', details: undefined });
    const custom = new AppError('VALIDATION_ERROR', tx('validation.phoneInvalid'), { field: 'phone' });
    expect(toErrorResult(custom, 'en').error).toEqual({ code: 'VALIDATION_ERROR', message: 'Enter a valid phone number.', details: { field: 'phone' } });
    expect(toErrorResult(custom).error.message).toBe('Zadejte platné telefonní číslo.');
  });

  it('turns Zod issue messages into translatable texts', () => {
    const parsed = createReservationSchema.safeParse({ pickupDate: '2026-12-07', pickupTime: '08:00', items: [], customerName: 'J', idempotencyKey: 'key-12345678' });
    expect(parsed.success).toBe(false);
    const messages = parsed.error!.issues.map((issue) => localize(issue.message, 'en'));
    expect(messages).toContain('Select at least one product.');
    expect(messages).toContain('Enter your name.');
    const hours = bakerySettingsInputSchema.shape.openingHours.safeParse({ ...Object.fromEntries(['1', '2', '3', '4', '5', '6', '7'].map((d) => [d, null])), '1': { open: '18:00', close: '07:00' } });
    expect(localize(hours.error!.issues[0].message, 'cs')).toBe('Otevírací čas musí být před zavíracím.');
  });

  it('defaults the reservation locale to Czech and accepts English only', () => {
    const base = { pickupDate: '2026-12-07', pickupTime: '08:00', items: [{ productId: '00000000-0000-4000-8000-000000000003', quantity: 1 }], customerName: 'Jana', idempotencyKey: 'key-12345678' };
    expect(createReservationSchema.parse(base).locale).toBe('cs');
    expect(createReservationSchema.parse({ ...base, locale: 'en' }).locale).toBe('en');
    expect(createReservationSchema.safeParse({ ...base, locale: 'de' }).success).toBe(false);
  });
});

describe('product translations', () => {
  it('trims translations, drops empty texts and keeps "left out" distinct from "cleared"', () => {
    expect(productInputSchema.parse(productInput()).translations).toBeUndefined();
    expect(productInputSchema.parse(productInput({ translations: { en: { name: '  Bread ', description: '  ', ingredients: '' } } })).translations).toEqual({ en: { name: 'Bread' } });
    expect(productInputSchema.parse(productInput({ translations: { en: { name: '' } } })).translations).toEqual({});
    expect(productInputSchema.parse(productInput({ translations: {} })).translations).toEqual({});
    expect(productInputSchema.safeParse(productInput({ translations: { en: { name: 'x'.repeat(81) } } })).success).toBe(false);
  });

  it('falls back to the Czech texts for missing translations', () => {
    const product = { name: 'Rohlík', description: 'Klasický rohlík.', ingredients: 'mouka', translations: { en: { name: 'Bread roll' } } };
    expect(localizeProduct(product, 'en')).toEqual({ name: 'Bread roll', description: 'Klasický rohlík.', ingredients: 'mouka' });
    expect(localizeProduct(product, 'cs')).toEqual({ name: 'Rohlík', description: 'Klasický rohlík.', ingredients: 'mouka' });
    expect(localizeProduct({ ...product, translations: {} }, 'en').name).toBe('Rohlík');
  });
});

describe('labels', () => {
  it('keeps the Czech maps and offers English per locale', () => {
    expect(allergenLabels.milk).toBe('Mléko');
    expect(allergenLabel('milk')).toBe('Mléko');
    expect(allergenLabel('milk', 'en')).toBe('Milk');
    expect(weekdayLabels['1']).toBe('Pondělí');
    expect(weekdayLabel('7', 'en')).toBe('Sunday');
    expect(reservationStatusLabels.no_show).toBe('Nevyzvednutá');
    expect(reservationStatusLabel('no_show', 'en')).toBe('Not collected');
    expect(reservationSourceLabel('voice', 'en')).toBe('AI receptionist');
  });
});
