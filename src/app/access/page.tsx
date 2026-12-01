/**
 * Demo access page at `/access`.
 * AccessPage({ searchParams }) - password form posting to /api/access; `searchParams.error` (`invalid` | `rate`) selects the error message, `searchParams.next` is the sanitized return path.
 */
import type { Metadata } from 'next';
import { Lock } from 'lucide-react';
import { Alert, Button, Field, Input } from '@/components/ui';
import { safeNextPath } from '@/modules/access/session';

export const metadata: Metadata = { title: 'Přístup do dema' };

const errors: Record<string, string> = {
  invalid: 'Nesprávné heslo.',
  rate: 'Příliš mnoho pokusů. Zkuste to prosím za 15 minut.',
};

export default async function AccessPage({ searchParams }: PageProps<'/access'>) {
  const params = await searchParams;
  const error = typeof params.error === 'string' ? errors[params.error] : undefined;
  const next = safeNextPath(typeof params.next === 'string' ? params.next : '/');

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Lock className="size-5" aria-hidden />
          </span>
          <div>
            <h1 className="text-lg font-semibold">BakePlan – demo</h1>
            <p className="text-sm text-muted">Pro vstup zadejte přístupové heslo.</p>
          </div>
        </div>
        <form method="post" action="/api/access" className="space-y-4">
          <input type="hidden" name="next" value={next} />
          <Field label="Heslo" htmlFor="password">
            <Input id="password" name="password" type="password" autoComplete="current-password" required autoFocus />
          </Field>
          {error && <Alert tone="danger">{error}</Alert>}
          <Button type="submit" className="w-full">
            Vstoupit
          </Button>
        </form>
      </div>
    </main>
  );
}
