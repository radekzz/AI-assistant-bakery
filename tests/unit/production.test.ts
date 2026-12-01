/**
 * Unit tests of the production buffer calculation: specification examples, fixed buffer ignores
 * reservations, percentage buffer rounds up, minimum buffer for both types, reservations take
 * priority over the buffer when capacity is short and are never dropped, and manual adjustment is
 * applied on top but never below reservations.
 */
import { describe, expect, it } from 'vitest';
import { calculateBuffer, calculatePlanLine, finalQuantity } from '@/modules/production/calculate';

describe('production buffer calculation', () => {
  it('matches the examples from the specification', () => {
    const cases = [
      { reserved: 30, buffer: { type: 'fixed', value: 15, minimumQuantity: 0 }, planned: 45 },
      { reserved: 150, buffer: { type: 'percentage', value: 40, minimumQuantity: 50 }, planned: 210 },
      { reserved: 20, buffer: { type: 'percentage', value: 25, minimumQuantity: 10 }, planned: 30 },
      { reserved: 0, buffer: { type: 'percentage', value: 30, minimumQuantity: 5 }, planned: 5 },
    ] as const;
    for (const c of cases) {
      expect(calculatePlanLine({ reserved: c.reserved, buffer: c.buffer, capacity: 10_000 }).autoQuantity).toBe(c.planned);
    }
  });

  it('fixed buffer ignores reservations', () => {
    expect(calculateBuffer(0, { type: 'fixed', value: 12, minimumQuantity: 0 })).toBe(12);
    expect(calculateBuffer(500, { type: 'fixed', value: 12, minimumQuantity: 0 })).toBe(12);
  });

  it('percentage buffer rounds up', () => {
    expect(calculateBuffer(7, { type: 'percentage', value: 10, minimumQuantity: 0 })).toBe(1);
    expect(calculateBuffer(10, { type: 'percentage', value: 25, minimumQuantity: 0 })).toBe(3);
  });

  it('minimum buffer applies to both types', () => {
    expect(calculateBuffer(10, { type: 'percentage', value: 10, minimumQuantity: 8 })).toBe(8);
    expect(calculateBuffer(10, { type: 'fixed', value: 2, minimumQuantity: 5 })).toBe(5);
  });

  it('zero reservations with no minimum plans nothing for percentage products', () => {
    const line = calculatePlanLine({ reserved: 0, buffer: { type: 'percentage', value: 40, minimumQuantity: 0 }, capacity: 100 });
    expect(line).toMatchObject({ reserved: 0, calculatedBuffer: 0, autoQuantity: 0, capacityLimited: false });
  });

  it('reservations have priority over buffer when capacity is short', () => {
    const line = calculatePlanLine({ reserved: 90, buffer: { type: 'fixed', value: 20, minimumQuantity: 0 }, capacity: 100 });
    expect(line).toMatchObject({ calculatedBuffer: 20, appliedBuffer: 10, autoQuantity: 100, capacityLimited: true });
  });

  it('never drops confirmed reservations even above capacity', () => {
    const line = calculatePlanLine({ reserved: 120, buffer: { type: 'fixed', value: 20, minimumQuantity: 0 }, capacity: 100 });
    expect(line.autoQuantity).toBe(120);
    expect(line.appliedBuffer).toBe(0);
    expect(line.capacityLimited).toBe(true);
  });

  it('manual adjustment is applied on top but never below reservations', () => {
    expect(finalQuantity({ reserved: 30, autoQuantity: 45 }, 5)).toBe(50);
    expect(finalQuantity({ reserved: 30, autoQuantity: 45 }, -40)).toBe(30);
  });
});
