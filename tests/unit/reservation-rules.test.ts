/**
 * Unit tests of reservation rules in bakery time (Europe/Prague): timezone conversion incl. DST
 * change days (2026-03-29, 2026-10-25) and bakery-local dates, reservation cutoff (default midnight
 * of the pickup day, N days before at a time, previous closing time skipping closed days), bookable
 * dates (closed days, past and too distant dates), customer modification rules, pickup slots within
 * opening hours, price totals in integer minor units, Czech phone normalization to E.164, and the
 * overnight production date (today before opening, next open day from opening on).
 * Notes: the "without recursing" test is a regression: when today was past its cutoff, checking it
 * called bookableDates again and recursed until the stack overflowed (~1.5 s).
 * Fixed dates: 2026-12-01 is a Tuesday, Prague is UTC+1 in December, 2026-12-06 is a closed Sunday
 * and 2026-12-10 a closed date.
 */
import { describe, expect, it } from 'vitest';
import { AppError } from '@/lib/errors';
import { dayAndMonthStart, localDateOf, zonedToUtc } from '@/lib/time';
import {
  assertDateBookable,
  bookableDates,
  productionDate,
  canCustomerModify,
  nextBookableDate,
  normalizeItems,
  normalizePhone,
  pickupSlots,
  priceItems,
  reservationCutoff,
} from '@/modules/reservations/rules';
import type { BakerySettings } from '@/modules/settings/types';

const settings: BakerySettings = {
  name: 'Test',
  timezone: 'Europe/Prague',
  openingHours: {
    '1': { open: '06:30', close: '18:00' },
    '2': { open: '06:30', close: '18:00' },
    '3': { open: '06:30', close: '18:00' },
    '4': { open: '06:30', close: '18:00' },
    '5': { open: '06:30', close: '18:00' },
    '6': { open: '07:00', close: '12:00' },
    '7': null,
  },
  closedDates: ['2026-12-10'],
  cutoffMode: 'fixed',
  cutoffDaysBefore: 0,
  cutoffTime: '00:00',
  pickupSlotMinutes: 30,
  maxDaysAhead: 14,
};

const code = (fn: () => void) => {
  try {
    fn();
    return null;
  } catch (error) {
    return (error as AppError).code;
  }
};

describe('timezone handling', () => {
  it('converts Prague wall time to UTC in winter and summer', () => {
    expect(zonedToUtc('2026-01-15', '00:00', 'Europe/Prague').toISOString()).toBe('2026-01-14T23:00:00.000Z');
    expect(zonedToUtc('2026-07-15', '00:00', 'Europe/Prague').toISOString()).toBe('2026-07-14T22:00:00.000Z');
  });

  it('handles the DST change days', () => {
    expect(zonedToUtc('2026-03-29', '00:00', 'Europe/Prague').toISOString()).toBe('2026-03-28T23:00:00.000Z');
    expect(zonedToUtc('2026-03-30', '00:00', 'Europe/Prague').toISOString()).toBe('2026-03-29T22:00:00.000Z');
    expect(zonedToUtc('2026-10-26', '00:00', 'Europe/Prague').toISOString()).toBe('2026-10-25T23:00:00.000Z');
  });

  it('derives the bakery-local date, not the UTC date', () => {
    expect(localDateOf(new Date('2026-07-14T22:30:00Z'), 'Europe/Prague')).toBe('2026-07-15');
    expect(localDateOf(new Date('2026-07-14T21:30:00Z'), 'Europe/Prague')).toBe('2026-07-14');
  });

  it('computes day and month start in bakery time', () => {
    const { dayStart, monthStart } = dayAndMonthStart(new Date('2026-07-15T10:00:00Z'), 'Europe/Prague');
    expect(dayStart.toISOString()).toBe('2026-07-14T22:00:00.000Z');
    expect(monthStart.toISOString()).toBe('2026-06-30T22:00:00.000Z');
  });
});

describe('reservation cutoff', () => {
  it('defaults to midnight at the start of the pickup day', () => {
    expect(reservationCutoff('2026-12-02', settings).toISOString()).toBe('2026-12-01T23:00:00.000Z');
  });

  it('accepts reservations until midnight and rejects after', () => {
    const before = new Date('2026-12-01T22:59:59Z');
    const after = new Date('2026-12-01T23:00:00Z');
    expect(code(() => assertDateBookable('2026-12-02', settings, before))).toBeNull();
    expect(code(() => assertDateBookable('2026-12-02', settings, after))).toBe('CUTOFF_PASSED');
  });

  it('offers the next available day after the cutoff', () => {
    const now = new Date('2026-12-01T23:30:00Z');
    expect(nextBookableDate(settings, now)).toBe('2026-12-03');
    expect(() => assertDateBookable('2026-12-02', settings, now)).toThrow(
      expect.objectContaining({ code: 'CUTOFF_PASSED', details: { nextAvailableDate: '2026-12-03' } }),
    );
  });

  it('supports a cutoff days before at a given time', () => {
    const custom = { ...settings, cutoffDaysBefore: 1, cutoffTime: '18:00' };
    expect(reservationCutoff('2026-12-02', custom).toISOString()).toBe('2026-12-01T17:00:00.000Z');
  });

  it('rejects closed days, past and too distant dates', () => {
    const now = new Date('2026-12-01T10:00:00Z');
    expect(code(() => assertDateBookable('2026-12-06', settings, now))).toBe('BAKERY_CLOSED');
    expect(code(() => assertDateBookable('2026-12-10', settings, now))).toBe('BAKERY_CLOSED');
    expect(code(() => assertDateBookable('2026-11-30', settings, now))).toBe('DATE_IN_PAST');
    expect(code(() => assertDateBookable('2026-12-20', settings, now))).toBe('DATE_TOO_FAR');
  });

  it('lists only bookable dates', () => {
    const dates = bookableDates(settings, new Date('2026-12-01T10:00:00Z'));
    expect(dates[0]).toBe('2026-12-02');
    expect(dates).not.toContain('2026-12-06');
    expect(dates).not.toContain('2026-12-01');
  });

  it('lists dates without recursing when today is past the cutoff (regression)', () => {
    const now = new Date('2026-12-01T10:00:00Z');
    const started = performance.now();
    for (let i = 0; i < 100; i++) bookableDates(settings, now);
    expect(performance.now() - started).toBeLessThan(200);
  });

  it('customers can modify only confirmed reservations before the cutoff', () => {
    const now = new Date('2026-12-01T10:00:00Z');
    expect(canCustomerModify({ status: 'confirmed', pickupDate: '2026-12-02' }, settings, now)).toBe(true);
    expect(canCustomerModify({ status: 'cancelled', pickupDate: '2026-12-02' }, settings, now)).toBe(false);
    expect(canCustomerModify({ status: 'confirmed', pickupDate: '2026-12-01' }, settings, now)).toBe(false);
  });
});

describe('pickup slots', () => {
  it('generates slots within opening hours', () => {
    const slots = pickupSlots('2026-12-05', settings);
    expect(slots[0]).toBe('07:00');
    expect(slots.at(-1)).toBe('11:30');
    expect(pickupSlots('2026-12-02', settings)[0]).toBe('06:30');
    expect(pickupSlots('2026-12-06', settings)).toEqual([]);
  });
});

describe('price calculation', () => {
  const products = new Map([
    ['a', { id: 'a', name: 'Rohlík', priceMinor: 400 }],
    ['b', { id: 'b', name: 'Chléb', priceMinor: 8900 }],
  ]);

  it('calculates totals in integer minor units', () => {
    const { lines, totalMinor } = priceItems([{ productId: 'a', quantity: 10 }, { productId: 'b', quantity: 2 }], products);
    expect(lines.map((l) => l.lineTotalMinor)).toEqual([4000, 17800]);
    expect(totalMinor).toBe(21800);
  });

  it('rejects unknown products', () => {
    expect(code(() => priceItems([{ productId: 'x', quantity: 1 }], products))).toBe('PRODUCT_NOT_FOUND');
  });

  it('merges duplicate lines', () => {
    expect(normalizeItems([{ productId: 'b', quantity: 1 }, { productId: 'a', quantity: 2 }, { productId: 'b', quantity: 3 }])).toEqual([
      { productId: 'a', quantity: 2 },
      { productId: 'b', quantity: 4 },
    ]);
  });
});

describe('phone normalization', () => {
  it('normalizes Czech numbers to E.164', () => {
    expect(normalizePhone('777 123 456')).toBe('+420777123456');
    expect(normalizePhone('+420 777-123-456')).toBe('+420777123456');
    expect(normalizePhone('00420777123456')).toBe('+420777123456');
    expect(normalizePhone('123')).toBeNull();
  });
});

describe('production date (overnight baking)', () => {
  it('is today before opening (the night bake for today)', () => {
    expect(productionDate(settings, new Date('2026-12-01T02:00:00Z'))).toBe('2026-12-01');
    expect(productionDate(settings, new Date('2026-12-01T05:29:00Z'))).toBe('2026-12-01');
  });

  it('is the next day from opening time on', () => {
    expect(productionDate(settings, new Date('2026-12-01T05:30:00Z'))).toBe('2026-12-02');
    expect(productionDate(settings, new Date('2026-12-01T21:00:00Z'))).toBe('2026-12-02');
  });

  it('skips closed days', () => {
    expect(productionDate(settings, new Date('2026-12-05T12:00:00Z'))).toBe('2026-12-07');
    expect(productionDate(settings, new Date('2026-12-09T12:00:00Z'))).toBe('2026-12-11');
    expect(productionDate(settings, new Date('2026-12-06T12:00:00Z'))).toBe('2026-12-07');
    expect(productionDate(settings, new Date('2026-12-06T02:00:00Z'))).toBe('2026-12-07');
  });
});

describe('cutoff at the previous closing time', () => {
  const closing = { ...settings, cutoffMode: 'previous_closing' as const };

  it('closes reservations at the closing time of the previous open day', () => {
    expect(reservationCutoff('2026-12-01', closing).toISOString()).toBe('2026-11-30T17:00:00.000Z');
    expect(reservationCutoff('2026-12-07', closing).toISOString()).toBe('2026-12-05T11:00:00.000Z');
    expect(reservationCutoff('2026-12-11', closing).toISOString()).toBe('2026-12-09T17:00:00.000Z');
  });

  it('accepts reservations until closing and rejects them afterwards', () => {
    expect(code(() => assertDateBookable('2026-12-02', closing, new Date('2026-12-01T16:59:00Z')))).toBeNull();
    expect(code(() => assertDateBookable('2026-12-02', closing, new Date('2026-12-01T17:00:00Z')))).toBe('CUTOFF_PASSED');
    expect(bookableDates(closing, new Date('2026-12-01T17:30:00Z'))[0]).toBe('2026-12-03');
  });
});
