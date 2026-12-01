/**
 * Locale context for client components.
 *
 * - I18nProvider({ locale, children }): set once in the root layout from the locale cookie.
 * - useI18n(): { locale, m } where m is the UI dictionary of the current language.
 */
'use client';
import { createContext, useContext, type ReactNode } from 'react';
import { defaultLocale, type Locale } from './config';
import { messages, type Messages } from './messages';

const I18nContext = createContext<Locale>(defaultLocale);

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <I18nContext.Provider value={locale}>{children}</I18nContext.Provider>;
}

export function useI18n(): { locale: Locale; m: Messages } {
  const locale = useContext(I18nContext);
  return { locale, m: messages[locale] };
}
