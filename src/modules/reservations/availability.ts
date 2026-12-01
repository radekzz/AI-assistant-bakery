/**
 * Customer-facing availability, computed on the server; the browser only displays it.
 * - getDayAvailability(date, now?, excludeReservationId?): whether the day is bookable (with reason), pickup slots and
 *   remaining quantity per product (excludeReservationId ignores the customer's own reservation when editing).
 * - getBookableDates(now?): dates open for reservations.
 */
import 'server-only';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { listAvailableProducts } from '@/modules/products/repository';
import type { Allergen } from '@/modules/products/types';
import { getBakerySettings } from '@/modules/settings/repository';
import { assertDateBookable, bookableDates, pickupSlots } from './rules';
import { reservedQuantities } from './service';

export interface DayAvailability {
  date: string;
  bookable: boolean;
  reason: string | null;
  slots: string[];
  products: { id: string; name: string; description: string; priceMinor: number; imageUrl: string | null; allergens: Allergen[]; available: number }[];
}

export async function getDayAvailability(date: string, now = new Date(), excludeReservationId: string | null = null): Promise<DayAvailability> {
  const settings = await getBakerySettings();
  try {
    assertDateBookable(date, settings, now);
  } catch (error) {
    return { date, bookable: false, reason: error instanceof AppError ? error.message : 'Nedostupné', slots: [], products: [] };
  }
  const products = await listAvailableProducts();
  const reserved = await reservedQuantities(db(), date, products.map((p) => p.id), excludeReservationId);
  return {
    date,
    bookable: true,
    reason: null,
    slots: pickupSlots(date, settings),
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      priceMinor: p.priceMinor,
      imageUrl: p.imageUrl,
      allergens: p.allergens,
      available: Math.max(p.dailyCapacity - (reserved.get(p.id) ?? 0), 0),
    })),
  };
}

export async function getBookableDates(now = new Date()): Promise<string[]> {
  return bookableDates(await getBakerySettings(), now);
}
