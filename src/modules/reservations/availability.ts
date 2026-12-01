/**
 * Customer-facing availability, computed on the server; the browser only displays it.
 * - getDayAvailability(date, now?, excludeReservationId?, locale = 'cs'): whether the day is bookable (with reason), pickup
 *   slots and remaining quantity per product (excludeReservationId ignores the customer's own reservation when editing).
 *   The reason and the product name and description are in the given UI language.
 * - getBookableDates(now?): dates open for reservations.
 */
import 'server-only';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { defaultLocale, type Locale } from '@/i18n/config';
import { localize, textFor } from '@/i18n/server-text';
import { listAvailableProducts } from '@/modules/products/repository';
import { localizeProduct, type Allergen } from '@/modules/products/types';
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

export async function getDayAvailability(
  date: string,
  now = new Date(),
  excludeReservationId: string | null = null,
  locale: Locale = defaultLocale,
): Promise<DayAvailability> {
  const settings = await getBakerySettings();
  try {
    assertDateBookable(date, settings, now);
  } catch (error) {
    return { date, bookable: false, reason: error instanceof AppError ? localize(error.message, locale) : textFor('validation.unavailable', locale), slots: [], products: [] };
  }
  const products = await listAvailableProducts();
  const reserved = await reservedQuantities(db(), date, products.map((p) => p.id), excludeReservationId);
  return {
    date,
    bookable: true,
    reason: null,
    slots: pickupSlots(date, settings),
    products: products.map((p) => {
      const texts = localizeProduct(p, locale);
      return {
        id: p.id,
        name: texts.name,
        description: texts.description,
        priceMinor: p.priceMinor,
        imageUrl: p.imageUrl,
        allergens: p.allergens,
        available: Math.max(p.dailyCapacity - (reserved.get(p.id) ?? 0), 0),
      };
    }),
  };
}

export async function getBookableDates(now = new Date()): Promise<string[]> {
  return bookableDates(await getBakerySettings(), now);
}
