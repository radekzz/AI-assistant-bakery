/**
 * LanguageSwitcher({ className? }): CZ / EN toggle used in the customer header and the admin navigation.
 * Stores the choice with setLocaleAction and refreshes the page so server components render in the new language.
 */
'use client';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { setLocaleAction } from '@/i18n/actions';
import { useI18n } from '@/i18n/client';
import { locales } from '@/i18n/config';
import { cx } from './ui';

export function LanguageSwitcher({ className }: { className?: string }) {
  const { locale, m } = useI18n();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div role="group" aria-label={m.common.language.label} className={cx('flex items-center gap-1 text-xs font-medium', className)}>
      {locales.map((value) => (
        <button
          key={value}
          type="button"
          lang={value}
          aria-pressed={locale === value}
          disabled={pending}
          onClick={() =>
            start(async () => {
              await setLocaleAction(value);
              router.refresh();
            })
          }
          className={cx('rounded px-1.5 py-0.5 uppercase', locale === value ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink')}
        >
          {value === 'cs' ? 'CZ' : 'EN'}
        </button>
      ))}
    </div>
  );
}
