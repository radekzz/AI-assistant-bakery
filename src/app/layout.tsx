/**
 * Root layout of all pages: html/body, Geist font, global CSS, default metadata (no indexing) and viewport.
 * RootLayout({ children }) - wraps every page.
 * Notes: `dynamic = 'force-dynamic'` because every page reads live data (reservations, plan, settings); nothing is prerendered.
 */
import type { Metadata, Viewport } from 'next';
import { Geist } from 'next/font/google';
import './globals.css';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin', 'latin-ext'] });

export const metadata: Metadata = {
  title: { default: 'Pekárna U Kvásku', template: '%s · Pekárna U Kvásku' },
  description: 'Rezervace pečiva a plánování výroby.',
  robots: { index: false, follow: false, nocache: true },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#faf8f5' };

export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="cs" className={`${geistSans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
