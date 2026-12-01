/**
 * Reservation types and zod schemas shared by all channels.
 * - ReservationSource, ReservationStatus with Czech labels (reservationStatusLabels, reservationSourceLabels).
 * - MAX_QUANTITY_PER_ITEM, itemsSchema, phoneSchema.
 * - optionalPhoneSchema / emailSchema: empty string means "not provided"; e-mail is trimmed and stored lower-cased.
 * - createReservationSchema / updateReservationSchema with their input types.
 * - Reservation, ReservationItem: reservation as used by the app.
 * - Actor: who performs an action; customers (web/voice) are bound by the cutoff, staff may also change statuses.
 */
import { z } from 'zod';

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

export const MAX_QUANTITY_PER_ITEM = 500;

export const itemsSchema = z
  .array(
    z.object({
      productId: z.uuid(),
      quantity: z.coerce.number().int().min(1).max(MAX_QUANTITY_PER_ITEM),
    }),
  )
  .min(1, 'Vyberte alespoň jeden produkt.')
  .max(30);

export const phoneSchema = z.string().trim().min(9).max(20);

export const optionalPhoneSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  phoneSchema.optional(),
);

export const emailSchema = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim().toLowerCase() || undefined : value),
  z.email('Zadejte platný e-mail.').max(254).optional(),
);

export const createReservationSchema = z.object({
  pickupDate: z.iso.date(),
  pickupTime: z.string().regex(/^\d{2}:\d{2}$/),
  items: itemsSchema,
  customerName: z.string().trim().min(2, 'Zadejte jméno.').max(80),
  customerPhone: optionalPhoneSchema,
  customerEmail: emailSchema,
  idempotencyKey: z.string().min(8).max(200),
});

export type CreateReservationInput = z.infer<typeof createReservationSchema>;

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
  confirmationEmailSentAt: Date | null;
  totalMinor: number;
  version: number;
  createdAt: Date;
  items: ReservationItem[];
}

export type Actor = { kind: 'customer'; channel: 'online' | 'voice' } | { kind: 'staff' };
