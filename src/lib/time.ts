/**
 * Timezone helpers based on Intl (no dependencies). Business dates are bakery-local 'YYYY-MM-DD' strings (LocalDate),
 * times 'HH:MM' (LocalTime); instants are UTC Date objects.
 * - zonedToUtc(date, time, timeZone): wall-clock time in the zone to a UTC instant (DST aware; a second pass corrects instants near a DST transition).
 * - localDateOf(instant, timeZone) / localTimeOf(instant, timeZone): local date / time of an instant.
 * - addDays(date, days), daysBetween(from, to), isoWeekday(date) (1 = Monday ... 7 = Sunday): calendar arithmetic on LocalDate.
 * - timeToMinutes(time) / minutesToTime(minutes): 'HH:MM' to minutes since midnight and back.
 * - dayAndMonthStart(now, timeZone): first instant of the bakery-local day and month containing now.
 * - isLocalDate(value): validates 'YYYY-MM-DD' with a round-trip check that rejects impossible dates such as 2026-02-31.
 * - formatLocalDate(date, locale = 'cs'), formatDateTime(instant, timeZone, withSeconds?, locale = 'cs'): display formatting
 *   in the UI language.
 */
import { defaultLocale, intlLocale, type Locale } from '@/i18n/config';

export type LocalDate = string;
export type LocalTime = string;

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let value = formatterCache.get(timeZone);
  if (!value) {
    value = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatterCache.set(timeZone, value);
  }
  return value;
}

function zonedParts(instant: Date, timeZone: string) {
  const parts = Object.fromEntries(formatter(timeZone).formatToParts(instant).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

function offsetMs(instant: Date, timeZone: string): number {
  const p = zonedParts(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

export function zonedToUtc(date: LocalDate, time: LocalTime, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const wallAsUtc = Date.UTC(y, m - 1, d, hh, mm);
  let result = wallAsUtc - offsetMs(new Date(wallAsUtc), timeZone);
  result = wallAsUtc - offsetMs(new Date(result), timeZone);
  return new Date(result);
}

export function localDateOf(instant: Date, timeZone: string): LocalDate {
  const p = zonedParts(instant, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function localTimeOf(instant: Date, timeZone: string): LocalTime {
  const p = zonedParts(instant, timeZone);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const [y, m, d] = date.split('-').map(Number);
  const value = new Date(Date.UTC(y, m - 1, d + days));
  return value.toISOString().slice(0, 10);
}

export function isoWeekday(date: LocalDate): number {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 ? 7 : day;
}

export function daysBetween(from: LocalDate, to: LocalDate): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function timeToMinutes(time: LocalTime): number {
  const [hh, mm] = time.split(':').map(Number);
  return hh * 60 + mm;
}

export function minutesToTime(minutes: number): LocalTime {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

export function dayAndMonthStart(now: Date, timeZone: string): { dayStart: Date; monthStart: Date } {
  const today = localDateOf(now, timeZone);
  return {
    dayStart: zonedToUtc(today, '00:00', timeZone),
    monthStart: zonedToUtc(`${today.slice(0, 7)}-01`, '00:00', timeZone),
  };
}

export const isLocalDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

const dateFormats = new Map<Locale, Intl.DateTimeFormat>();

export function formatLocalDate(date: LocalDate, locale: Locale = defaultLocale): string {
  let format = dateFormats.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(intlLocale(locale), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    dateFormats.set(locale, format);
  }
  return format.format(new Date(`${date}T12:00:00Z`));
}

export function formatDateTime(instant: Date, timeZone: string, withSeconds = false, locale: Locale = defaultLocale): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'short', timeStyle: withSeconds ? 'medium' : 'short', timeZone }).format(instant);
}
