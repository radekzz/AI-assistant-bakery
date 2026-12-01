/**
 * Reservation types and zod schemas shared by all channels.
 * - ReservationSource, ReservationStatus with Czech labels (reservationStatusLabels, reservationSourceLabels); labels per UI
 *   language: reservationStatusLabelsByLocale / reservationStatusLabel(status, locale = 'cs'),
 *   reservationSourceLabelsByLocale / reservationSourceLabel(source, locale = 'cs').
 * - MAX_QUANTITY_PER_ITEM, itemsSchema, phoneSchema.
 * - optionalPhoneSchema / emailSchema: empty string means "not provided"; e-mail is trimmed and stored lower-cased.
 * - createReservationSchema / updateReservationSchema with their input types; createReservationSchema takes an optional
 *   locale ('cs' | 'en', default 'cs'): the customer's language, used for the confirmation e-mail.
 * - Messages are translatable texts (tx keys).
 * - Reservation, ReservationItem: reservation as used by the app (locale = the customer's language).
 * - Actor: who performs an action; customers (web/voice) are bound by the cutoff, staff may also change statuses.
 */
import { z } from 'zod';
import { defaultLocale, locales, type Locale } from '@/i18n/config';
import { tx } from '@/i18n/server-text';

export type ReservationSource = 'online' | 'voice' | 'manual';
export type ReservationStatus = 'confirmed' | 'cancelled' | 'collected' | 'no_show';

export const reservationStatusLabels: Record<ReservationStatus, string> = {
  confirmed: 'Potvrzená',
  cancelled: 'Zrušená',
  collected: 'Vyzvednutá',
  no_show: 'Nevyzvednutá',
};

export const reservationSourceLabels: Record<ReservationSource, string> = {
  online: 'Online',
  voice: 'AI recepční',
  manual: 'Ručně',
};

export const reservationStatusLabelsByLocale: Record<Locale, Record<ReservationStatus, string>> = {
  cs: reservationStatusLabels,
  en: { confirmed: 'Confirmed', cancelled: 'Cancelled', collected: 'Collected', no_show: 'Not collected' },
};

export const reservationSourceLabelsByLocale: Record<Locale, Record<ReservationSource, string>> = {
  cs: reservationSourceLabels,
  en: { online: 'Online', voice: 'AI receptionist', manual: 'Manual' },
};

export const reservationStatusLabel = (status: ReservationStatus, locale: Locale = defaultLocale): string => reservationStatusLabelsByLocale[locale][status];

export const reservationSourceLabel = (source: ReservationSource, locale: Locale = defaultLocale): string => reservationSourceLabelsByLocale[locale][source];

export const MAX_QUANTITY_PER_ITEM = 500;

export const itemsSchema = z
  .array(
    z.object({
      productId: z.uuid(),
      quantity: z.coerce.number().int().min(1).max(MAX_QUANTITY_PER_ITEM),
    }),
  )
  .min(1, tx('validation.itemsRequired'))
  .max(30);

export const phoneSchema = z.string().trim().min(9).max(20);

export const optionalPhoneSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  phoneSchema.optional(),
);

export const emailSchema = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim().toLowerCase() || undefined : value),
  z.email(tx('validation.emailInvalid')).max(254).optional(),
);

export const createReservationSchema = z.object({
  pickupDate: z.iso.date(),
  pickupTime: z.string().regex(/^\d{2}:\d{2}$/),
  items: itemsSchema,
  customerName: z.string().trim().min(2, tx('validation.nameRequired')).max(80),
  customerPhone: optionalPhoneSchema,
  customerEmail: emailSchema,
  idempotencyKey: z.string().min(8).max(200),
  locale: z.enum(locales).default(defaultLocale),
});

export type CreateReservationInput = Omit<z.infer<typeof createReservationSchema>, 'locale'> & { locale?: Locale };

export const updateReservationSchema = z.object({
  pickupDate: z.iso.date(),
  pickupTime: z.string().regex(/^\d{2}:\d{2}$/),
  items: itemsSchema,
  customerName: z.string().trim().min(2).max(80).optional(),
  customerPhone: phoneSchema.optional(),
  customerEmail: emailSchema,
  expectedVersion: z.number().int().positive().optional(),
});

export type UpdateReservationInput = z.infer<typeof updateReservationSchema>;

export interface ReservationItem {
  productId: string;
  productName: string;
  unitPriceMinor: number;
  quantity: number;
}

export interface Reservation {
  id: string;
  code: string;
  source: ReservationSource;
  status: ReservationStatus;
  pickupDate: string;
  pickupTime: string;
  customerName: string;
  customerPhone: string | null;
  customerEmail: string | null;
  locale: Locale;
  confirmationEmailSentAt: Date | null;
  totalMinor: number;
  version: number;
  createdAt: Date;
  items: ReservationItem[];
}

export type Actor = { kind: 'customer'; channel: 'online' | 'voice' } | { kind: 'staff' };
