/**
 * Root layout of all pages: html/body in the visitor's language, Geist font, global CSS, I18nProvider, default metadata
 * (localized description, no indexing) and viewport.
 * generateMetadata() - default title template and description in the current language.
 * RootLayout({ children }) - wraps every page.
 * Notes: `dynamic = 'force-dynamic'` because every page reads live data (reservations, plan, settings); nothing is prerendered.
 */
import type { Metadata, Viewport } from 'next';
import { Geist } from 'next/font/google';
import './globals.css';
import { I18nProvider } from '@/i18n/client';
import { getLocale, getMessages } from '@/i18n/server';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin', 'latin-ext'] });

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages();
  return {
    title: { default: 'Pekárna U Kvásku', template: '%s · Pekárna U Kvásku' },
    description: m.customer.meta.description,
    robots: { index: false, follow: false, nocache: true },
  };
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#faf8f5' };

export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={`${geistSans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <I18nProvider locale={locale}>{children}</I18nProvider>
      </body>
    </html>
  );
}
