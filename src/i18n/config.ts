/**
 * Supported UI languages and helpers shared by the server and the browser.
 *
 * - locales, Locale, defaultLocale ('cs'), LOCALE_COOKIE ('locale'): the language is stored in a cookie, URLs stay the same.
 * - isLocale(value): type guard for a supported locale.
 * - toLocale(value): returns a supported locale or the default.
 * - intlLocale(locale): BCP 47 tag for Intl formatting ('cs-CZ' / 'en-GB': 24-hour time and day-month dates).
 * - speechLocale(locale): tag for speech recognition and synthesis ('cs-CZ' / 'en-US').
 */

export const locales = ['cs', 'en'] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = 'cs';
export const LOCALE_COOKIE = 'locale';

export const isLocale = (value: unknown): value is Locale => typeof value === 'string' && (locales as readonly string[]).includes(value);

export const toLocale = (value: unknown): Locale => (isLocale(value) ? value : defaultLocale);

export const intlLocale = (locale: Locale): string => (locale === 'en' ? 'en-GB' : 'cs-CZ');

export const speechLocale = (locale: Locale): string => (locale === 'en' ? 'en-US' : 'cs-CZ');
