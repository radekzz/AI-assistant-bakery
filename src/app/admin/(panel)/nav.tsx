/**
 * Client admin navigation.
 * AdminNav() - links to the admin sections in the UI language, marking the current one by pathname.
 */
'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cx } from '@/components/ui';
import { useI18n } from '@/i18n/client';

const items = [
  { href: '/admin', key: 'dashboard' },
  { href: '/admin/vyroba', key: 'plan' },
  { href: '/admin/rezervace', key: 'reservations' },
  { href: '/admin/produkty', key: 'products' },
  { href: '/admin/nastaveni', key: 'settings' },
] as const;

export function AdminNav() {
  const pathname = usePathname();
  const { m } = useI18n();
  return (
    <nav aria-label={m.admin.nav.label} className="flex flex-wrap gap-1 text-sm">
      {items.map((item) => {
        const active = item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cx('rounded-md px-2.5 py-1.5', active ? 'bg-accent-soft font-medium text-accent-strong' : 'text-muted hover:text-ink')}
          >
            {m.admin.nav[item.key]}
          </Link>
        );
      })}
    </nav>
  );
}
