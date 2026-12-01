/**
 * Locale helpers for server components, server actions and route handlers.
 *
 * - getLocale(): the visitor's UI language from the locale cookie (default 'cs').
 * - getMessages(): the UI dictionary for that language ({ locale, m }).
 */
import 'server-only';
import { cookies } from 'next/headers';
import { LOCALE_COOKIE, toLocale, type Locale } from './config';
import { messages, type Messages } from './messages';

export async function getLocale(): Promise<Locale> {
  return toLocale((await cookies()).get(LOCALE_COOKIE)?.value);
}

export async function getMessages(): Promise<{ locale: Locale; m: Messages }> {
  const locale = await getLocale();
  return { locale, m: messages[locale] };
}
