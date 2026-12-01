/**
 * Pure reservation rules. No I/O, so every channel (web, voice, staff) and every test uses exactly the same logic.
 * - hoursFor(date, settings): opening hours of the date, or null when closed.
 * - reservationCutoff(pickupDate, settings): instant after which reservations for the date close. previous_closing: closing
 *   time of the last open day before pickup (Tuesday pickup -> Monday 18:00; Monday after a closed Sunday -> Saturday 12:00;
 *   no open day in two weeks -> midnight before pickup). fixed: (pickup date - cutoffDaysBefore) at cutoffTime.
 * - isCutoffPassed(pickupDate, settings, now): whether the cutoff has passed.
 * - assertDateBookable(pickupDate, settings, now): throws DATE_IN_PAST / DATE_TOO_FAR / BAKERY_CLOSED / CUTOFF_PASSED (with
 *   nextAvailableDate). The next date is computed only here, never inside the bookableDates loop (that recursed into a stack overflow).
 * - isDateBookable, bookableDates(settings, now), nextBookableDate(settings, now): non-throwing checks and the bookable horizon.
 * - productionDate(settings, now): pickup day being produced now; before today's opening it is today, from opening on the next open day.
 * - pickupSlots(pickupDate, settings): slots between opening and closing (closing excluded). assertPickupTime(date, time, settings).
 * - priceItems(items, products): server-side pricing in integer minor units.
 * - normalizeItems(items): merges duplicate product lines (sorted by product id).
 * - canCustomerModify(reservation, settings, now): confirmed and before the cutoff of its pickup day.
 * - normalizePhone(input): Czech phone numbers to E.164 (+420...), null when invalid.
 */
import { AppError, type ErrorCode } from '@/lib/errors';
import { addDays, daysBetween, isoWeekday, localDateOf, localTimeOf, minutesToTime, timeToMinutes, zonedToUtc, type LocalDate } from '@/lib/time';
import type { BakerySettings, DayHours } from '@/modules/settings/types';

export function hoursFor(date: LocalDate, settings: BakerySettings): DayHours {
  if (settings.closedDates.includes(date)) return null;
  const weekday = String(isoWeekday(date)) as keyof BakerySettings['openingHours'];
  return settings.openingHours[weekday];
}

export function reservationCutoff(pickupDate: LocalDate, settings: BakerySettings): Date {
  if (settings.cutoffMode === 'previous_closing') {
    for (let i = 1; i <= 14; i++) {
      const day = addDays(pickupDate, -i);
      const hours = hoursFor(day, settings);
      if (hours) return zonedToUtc(day, hours.close, settings.timezone);
    }
    return zonedToUtc(pickupDate, '00:00', settings.timezone);
  }
  return zonedToUtc(addDays(pickupDate, -settings.cutoffDaysBefore), settings.cutoffTime, settings.timezone);
}

export function isCutoffPassed(pickupDate: LocalDate, settings: BakerySettings, now: Date): boolean {
  return now.getTime() >= reservationCutoff(pickupDate, settings).getTime();
}

type DateProblem = Extract<ErrorCode, 'DATE_IN_PAST' | 'DATE_TOO_FAR' | 'BAKERY_CLOSED' | 'CUTOFF_PASSED'>;

function dateProblem(pickupDate: LocalDate, settings: BakerySettings, now: Date): DateProblem | null {
  const today = localDateOf(now, settings.timezone);
  if (pickupDate < today) return 'DATE_IN_PAST';
  if (daysBetween(today, pickupDate) > settings.maxDaysAhead) return 'DATE_TOO_FAR';
  if (!hoursFor(pickupDate, settings)) return 'BAKERY_CLOSED';
  if (isCutoffPassed(pickupDate, settings, now)) return 'CUTOFF_PASSED';
  return null;
}

export function assertDateBookable(pickupDate: LocalDate, settings: BakerySettings, now: Date): void {
  const problem = dateProblem(pickupDate, settings, now);
  if (!problem) return;
  throw new AppError(problem, undefined, problem === 'CUTOFF_PASSED' ? { nextAvailableDate: nextBookableDate(settings, now) } : undefined);
}

export function isDateBookable(pickupDate: LocalDate, settings: BakerySettings, now: Date): boolean {
  return dateProblem(pickupDate, settings, now) === null;
}

export function bookableDates(settings: BakerySettings, now: Date): LocalDate[] {
  const today = localDateOf(now, settings.timezone);
  const dates: LocalDate[] = [];
  for (let i = 0; i <= settings.maxDaysAhead; i++) {
    const date = addDays(today, i);
    if (isDateBookable(date, settings, now)) dates.push(date);
  }
  return dates;
}

export function nextBookableDate(settings: BakerySettings, now: Date): LocalDate | null {
  return bookableDates(settings, now)[0] ?? null;
}

export function productionDate(settings: BakerySettings, now: Date): LocalDate {
  const today = localDateOf(now, settings.timezone);
  const todayHours = hoursFor(today, settings);
  if (todayHours && timeToMinutes(localTimeOf(now, settings.timezone)) < timeToMinutes(todayHours.open)) return today;
  for (let i = 1; i <= Math.max(settings.maxDaysAhead, 14); i++) {
    const date = addDays(today, i);
    if (hoursFor(date, settings)) return date;
  }
  return addDays(today, 1);
}

export function pickupSlots(pickupDate: LocalDate, settings: BakerySettings): string[] {
  const hours = hoursFor(pickupDate, settings);
  if (!hours) return [];
  const slots: string[] = [];
  const step = settings.pickupSlotMinutes;
  const start = Math.ceil(timeToMinutes(hours.open) / step) * step;
  for (let minute = start; minute < timeToMinutes(hours.close); minute += step) slots.push(minutesToTime(minute));
  return slots;
}

export function assertPickupTime(pickupDate: LocalDate, pickupTime: string, settings: BakerySettings): void {
  if (!pickupSlots(pickupDate, settings).includes(pickupTime)) {
    throw new AppError('INVALID_PICKUP_TIME', undefined, { allowedSlots: pickupSlots(pickupDate, settings) });
  }
}

export interface PricedProduct {
  id: string;
  name: string;
  priceMinor: number;
}

export interface RequestedItem {
  productId: string;
  quantity: number;
}

export interface PricedLine {
  productId: string;
  productName: string;
  unitPriceMinor: number;
  quantity: number;
  lineTotalMinor: number;
}

export function priceItems(items: RequestedItem[], products: Map<string, PricedProduct>): { lines: PricedLine[]; totalMinor: number } {
  const lines = items.map((item) => {
    const product = products.get(item.productId);
    if (!product) throw new AppError('PRODUCT_NOT_FOUND', undefined, { productId: item.productId });
    return {
      productId: product.id,
      productName: product.name,
      unitPriceMinor: product.priceMinor,
      quantity: item.quantity,
      lineTotalMinor: product.priceMinor * item.quantity,
    };
  });
  return { lines, totalMinor: lines.reduce((sum, line) => sum + line.lineTotalMinor, 0) };
}

export function normalizeItems(items: RequestedItem[]): RequestedItem[] {
  const merged = new Map<string, number>();
  for (const item of items) merged.set(item.productId, (merged.get(item.productId) ?? 0) + item.quantity);
  return [...merged.entries()].map(([productId, quantity]) => ({ productId, quantity })).sort((a, b) => a.productId.localeCompare(b.productId));
}

export function canCustomerModify(reservation: { status: string; pickupDate: LocalDate }, settings: BakerySettings, now: Date): boolean {
  return reservation.status === 'confirmed' && !isCutoffPassed(reservation.pickupDate, settings, now);
}

export function normalizePhone(input: string): string | null {
  const compact = input.replace(/[\s().-]/g, '');
  if (/^\+\d{9,15}$/.test(compact)) return compact;
  if (/^00\d{9,15}$/.test(compact)) return `+${compact.slice(2)}`;
  if (/^\d{9}$/.test(compact)) return `+420${compact}`;
  return null;
}
