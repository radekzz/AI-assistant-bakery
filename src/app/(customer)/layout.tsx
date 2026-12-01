/**
 * Layout for the public customer site (route group `(customer)`): header with bakery name, navigation and language switcher, footer with admin link and demo logout.
 * CustomerLayout({ children }) - wraps customer pages; loads bakery settings for the name and texts in the visitor's language.
 */
import Link from 'next/link';
import { LanguageSwitcher } from '@/components/language-switcher';
import { getMessages } from '@/i18n/server';
import { getBakerySettings } from '@/modules/settings/repository';
import { demoAccessEnabled } from '@/modules/access/session';

export default async function CustomerLayout({ children }: LayoutProps<'/'>) {
  const [settings, { m }] = await Promise.all([getBakerySettings(), getMessages()]);
  const t = m.customer.layout;
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-4">
          <Link href="/" className="text-base font-semibold tracking-tight">
            {settings.name}
          </Link>
          <div className="flex flex-wrap items-center gap-4">
            <nav className="flex items-center gap-4 text-sm text-muted">
              <Link href="/rezervace" className="hover:text-ink">
                {t.reservation}
              </Link>
              <Link href="/rezervace/vyhledat" className="hover:text-ink">
                {t.myReservations}
              </Link>
            </nav>
            <LanguageSwitcher />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-muted">
          <span>{t.footer}</span>
          <div className="flex items-center gap-4">
            <Link href="/admin" className="hover:text-ink">
              {t.admin}
            </Link>
            {demoAccessEnabled() && (
              <form method="post" action="/api/access/logout">
                <button type="submit" className="hover:text-ink">
                  {t.logout}
                </button>
              </form>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
