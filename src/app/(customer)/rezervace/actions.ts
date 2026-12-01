/**
 * Customer-facing server actions. All business rules live in the Reservation Service; every action identifies the visitor (visitorKey) and returns a Result.
 * availabilityAction(date, token?) - availability of an ISO date; `token` excludes the customer's own reservation being edited.
 * quoteAction(items, token?) - validates items and returns priced lines and the total.
 * createReservationAction(input) - creates an online reservation (rate limited, e-mail required) and returns CreatedSummary (code, access token, pickup, total, e-mail).
 * updateReservationAction(token, { pickupDate, pickupTime, items }) - changes a reservation found by access token (optimistic version check, rate limited).
 * cancelReservationAction(token) - cancels the reservation as the customer.
 * lookupReservationAction(prevState, form) - form fields `code` and `contact` (e-mail or phone); both must match, attempts are rate limited per visitor; redirects to `/rezervace/[token]` or returns the error with the entered values.
 * Every message (errors, unavailability reason) is returned in the visitor's language; product names in availability and quote are the products' names in that language (Czech fallback). The created reservation stores the locale it was made in.
 * Notes: online customers have no other copy of the code, so the e-mail is mandatory. Mail configuration is checked before creating and is never allowed to fail (a created reservation must always show its code); `email` is returned only when a confirmation will actually be sent. Lookup returns the entered values because React resets the form after an action.
 */
'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { rateLimit, visitorKey } from '@/lib/api';
import { getLocale, getMessages } from '@/i18n/server';
import { AppError, toErrorResult, type Result } from '@/lib/errors';
import { isMailConfigured } from '@/lib/mailer';
import { productNames } from '@/modules/products/repository';
import { getDayAvailability, type DayAvailability } from '@/modules/reservations/availability';
import {
  accessTokenFor,
  cancelReservation,
  createReservation,
  findReservationByCodeAndContact,
  getReservationByAccessToken,
  quoteReservation,
  updateReservation,
} from '@/modules/reservations/service';
import { itemsSchema, type CreateReservationInput } from '@/modules/reservations/types';

export async function availabilityAction(date: string, token?: string): Promise<Result<DayAvailability>> {
  const locale = await getLocale();
  try {
    await visitorKey();
    if (!z.iso.date().safeParse(date).success) throw new AppError('VALIDATION_ERROR');
    const existing = token ? await getReservationByAccessToken(token) : null;
    return { ok: true, data: await getDayAvailability(date, new Date(), existing?.id ?? null, locale) };
  } catch (error) {
    return toErrorResult(error, locale);
  }
}

export async function quoteAction(items: unknown, token?: string): Promise<Result<{ lines: { productName: string; quantity: number; lineTotalMinor: number }[]; totalMinor: number }>> {
  const locale = await getLocale();
  try {
    await visitorKey();
    const parsed = itemsSchema.safeParse(items);
    if (!parsed.success) throw new AppError('VALIDATION_ERROR');
    const existing = token ? await getReservationByAccessToken(token) : null;
    const [quote, names] = await Promise.all([quoteReservation(parsed.data, existing?.id ?? null), productNames(locale)]);
    return { ok: true, data: { lines: quote.lines.map((line) => ({ ...line, productName: names.get(line.productId) ?? line.productName })), totalMinor: quote.totalMinor } };
  } catch (error) {
    return toErrorResult(error, locale);
  }
}

export interface CreatedSummary {
  code: string;
  token: string;
  pickupDate: string;
  pickupTime: string;
  totalMinor: number;
  email: string | null;
}

export async function createReservationAction(input: CreateReservationInput): Promise<Result<CreatedSummary>> {
  const { locale, m } = await getMessages();
  try {
    const visitor = await visitorKey();
    await rateLimit(`reservation-create:${visitor}`, 15, 3600);
    if (typeof input?.customerEmail !== 'string' || input.customerEmail.trim() === '') throw new AppError('VALIDATION_ERROR', m.customer.wizard.errors.emailRequired);
    const emailSent = await isMailConfigured().catch(() => false);
    const { reservation, accessToken } = await createReservation('online', input);
    return {
      ok: true,
      data: { code: reservation.code, token: accessToken, pickupDate: reservation.pickupDate, pickupTime: reservation.pickupTime, totalMinor: reservation.totalMinor,
        email: emailSent ? reservation.customerEmail : null },
    };
  } catch (error) {
    return toErrorResult(error, locale);
  }
}

export async function updateReservationAction(token: string, input: { pickupDate: string; pickupTime: string; items: { productId: string; quantity: number }[] }): Promise<Result<null>> {
  const locale = await getLocale();
  try {
    await rateLimit(`reservation-update:${await visitorKey()}`, 30, 3600);
    const reservation = await getReservationByAccessToken(token);
    if (!reservation) throw new AppError('RESERVATION_NOT_FOUND');
    await updateReservation(reservation.id, { ...input, expectedVersion: reservation.version });
    return { ok: true, data: null };
  } catch (error) {
    return toErrorResult(error, locale);
  }
}

export async function cancelReservationAction(token: string): Promise<Result<null>> {
  const locale = await getLocale();
  try {
    await visitorKey();
    const reservation = await getReservationByAccessToken(token);
    if (!reservation) throw new AppError('RESERVATION_NOT_FOUND');
    await cancelReservation(reservation.id, { kind: 'customer', channel: 'online' });
    return { ok: true, data: null };
  } catch (error) {
    return toErrorResult(error, locale);
  }
}

export async function lookupReservationAction(
  _prev: { error?: string; code?: string; contact?: string } | undefined,
  form: FormData,
): Promise<{ error?: string; code?: string; contact?: string }> {
  const { locale, m } = await getMessages();
  let token: string | null = null;
  const entered = { code: String(form.get('code') ?? '').slice(0, 10), contact: String(form.get('contact') ?? '').slice(0, 254) };
  try {
    await rateLimit(`reservation-lookup:${await visitorKey()}`, 10, 900);
    const reservation = await findReservationByCodeAndContact(entered.code, entered.contact);
    if (reservation) token = await accessTokenFor(reservation.id);
  } catch (error) {
    return { ...entered, error: toErrorResult(error, locale).error.message };
  }
  if (!token) return { ...entered, error: m.customer.lookup.notFound };
  redirect(`/rezervace/${token}`);
}
