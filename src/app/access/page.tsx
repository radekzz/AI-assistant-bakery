/**
 * Demo access page at `/access`.
 * generateMetadata() - page title in the visitor's language.
 * AccessPage({ searchParams }) - language switcher and password form posting to /api/access; `searchParams.error` (`invalid` | `rate`) selects the localized error message, `searchParams.next` is the sanitized return path.
 */
import type { Metadata } from 'next';
import { Lock } from 'lucide-react';
import { LanguageSwitcher } from '@/components/language-switcher';
import { Alert, Button, Field, Input } from '@/components/ui';
import { getMessages } from '@/i18n/server';
import { safeNextPath } from '@/modules/access/session';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages();
  return { title: m.customer.access.metaTitle };
}

export default async function AccessPage({ searchParams }: PageProps<'/access'>) {
  const [params, { m }] = await Promise.all([searchParams, getMessages()]);
  const t = m.customer.access;
  const errors: Record<string, string> = t.errors;
  const error = typeof params.error === 'string' && Object.hasOwn(errors, params.error) ? errors[params.error] : undefined;
  const next = safeNextPath(typeof params.next === 'string' ? params.next : '/');

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <LanguageSwitcher className="mb-6 justify-end" />
        <div className="mb-8 flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Lock className="size-5" aria-hidden />
          </span>
          <div>
            <h1 className="text-lg font-semibold">{t.title}</h1>
            <p className="text-sm text-muted">{t.intro}</p>
          </div>
        </div>
        <form method="post" action="/api/access" className="space-y-4">
          <input type="hidden" name="next" value={next} />
          <Field label={t.password} htmlFor="password">
            <Input id="password" name="password" type="password" autoComplete="current-password" required autoFocus />
          </Field>
          {error && <Alert tone="danger">{error}</Alert>}
          <Button type="submit" className="w-full">
            {t.submit}
          </Button>
        </form>
      </div>
    </main>
  );
}
