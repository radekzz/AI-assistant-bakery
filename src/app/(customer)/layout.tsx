/**
 * Layout for the public customer site (route group `(customer)`): header with bakery name and navigation, footer with admin link and demo logout.
 * CustomerLayout({ children }) - wraps customer pages; loads bakery settings for the name.
 */
import Link from 'next/link';
import { getBakerySettings } from '@/modules/settings/repository';
import { demoAccessEnabled } from '@/modules/access/session';

export default async function CustomerLayout({ children }: LayoutProps<'/'>) {
  const settings = await getBakerySettings();
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4">
          <Link href="/" className="text-base font-semibold tracking-tight">
            {settings.name}
          </Link>
          <nav className="flex items-center gap-4 text-sm text-muted">
            <Link href="/rezervace" className="hover:text-ink">
              Rezervace
            </Link>
            <Link href="/rezervace/vyhledat" className="hover:text-ink">
              Moje rezervace
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-muted">
          <span>Demo aplikace BakePlan · fiktivní pekárna</span>
          <div className="flex items-center gap-4">
            <Link href="/admin" className="hover:text-ink">
              Administrace
            </Link>
            {demoAccessEnabled() && (
              <form method="post" action="/api/access/logout">
                <button type="submit" className="hover:text-ink">
                  Odhlásit z dema
                </button>
              </form>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
