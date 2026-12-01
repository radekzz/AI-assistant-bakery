/**
 * Server action for switching the UI language.
 *
 * - setLocaleAction(locale): stores a supported locale in the locale cookie for a year (ignores unknown values).
 */
'use server';
import { cookies } from 'next/headers';
import { isLocale, LOCALE_COOKIE } from './config';

export async function setLocaleAction(locale: string): Promise<void> {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', httpOnly: false });
}
