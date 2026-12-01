/**
 * Client admin navigation.
 * AdminNav() - links to the admin sections, marking the current one by pathname.
 */
'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cx } from '@/components/ui';

const items = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/vyroba', label: 'Výrobní plán' },
  { href: '/admin/rezervace', label: 'Rezervace' },
  { href: '/admin/produkty', label: 'Produkty' },
  { href: '/admin/nastaveni', label: 'Nastavení' },
];

export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Administrace" className="flex flex-wrap gap-1 text-sm">
      {items.map((item) => {
        const active = item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cx('rounded-md px-2.5 py-1.5', active ? 'bg-accent-soft font-medium text-accent-strong' : 'text-muted hover:text-ink')}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
