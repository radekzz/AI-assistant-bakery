/**
 * Bakery settings types and zod schemas.
 * - dayHoursSchema / openingHoursSchema: opening hours per ISO weekday '1'..'7' (null = closed), times 'HH:MM'.
 * - cutoffModes / CutoffMode: previous_closing = closing time of the last open day before pickup; fixed = days before + time.
 * - BakerySettings: effective settings (cutoffTime is 'HH:MM').
 * - bakerySettingsInputSchema / BakerySettingsInput: admin form input.
 * - weekdayLabels: Czech weekday names.
 */
import { z } from 'zod';
import type { LocalDate } from '@/lib/time';

const timeString = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Čas ve formátu HH:MM');

export const dayHoursSchema = z
  .object({ open: timeString, close: timeString })
  .refine((value) => value.open < value.close, 'Otevírací čas musí být před zavíracím.')
  .nullable();

export const openingHoursSchema = z.object({
  '1': dayHoursSchema,
  '2': dayHoursSchema,
  '3': dayHoursSchema,
  '4': dayHoursSchema,
  '5': dayHoursSchema,
  '6': dayHoursSchema,
  '7': dayHoursSchema,
});

export type OpeningHours = z.infer<typeof openingHoursSchema>;
export type DayHours = z.infer<typeof dayHoursSchema>;

export const cutoffModes = ['previous_closing', 'fixed'] as const;
export type CutoffMode = (typeof cutoffModes)[number];

export interface BakerySettings {
  name: string;
  timezone: string;
  openingHours: OpeningHours;
  closedDates: LocalDate[];
  cutoffMode: CutoffMode;
  cutoffDaysBefore: number;
  cutoffTime: string;
  pickupSlotMinutes: number;
  maxDaysAhead: number;
}

export const bakerySettingsInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  openingHours: openingHoursSchema,
  closedDates: z.array(z.iso.date()).max(366),
  cutoffMode: z.enum(cutoffModes),
  cutoffDaysBefore: z.coerce.number().int().min(0).max(7),
  cutoffTime: timeString,
  pickupSlotMinutes: z.coerce.number().int().refine((value) => [10, 15, 20, 30, 60].includes(value)),
  maxDaysAhead: z.coerce.number().int().min(1).max(60),
});

export type BakerySettingsInput = z.infer<typeof bakerySettingsInputSchema>;

export const weekdayLabels: Record<keyof OpeningHours, string> = {
  '1': 'Pondělí',
  '2': 'Úterý',
  '3': 'Středa',
  '4': 'Čtvrtek',
  '5': 'Pátek',
  '6': 'Sobota',
  '7': 'Neděle',
};
