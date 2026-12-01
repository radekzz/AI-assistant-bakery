/**
 * Admin login page at `/admin/login`.
 * generateMetadata() - localized page title.
 * AdminLoginPage() - redirects a signed-in admin to /admin, otherwise renders the language switcher and LoginForm.
 */
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LanguageSwitcher } from '@/components/language-switcher';
import { getMessages } from '@/i18n/server';
import { getAdmin } from '@/modules/auth/admin';
import { LoginForm } from './login-form';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).m.admin.meta.login };
}

export default async function AdminLoginPage() {
  if (await getAdmin()) redirect('/admin');
  const { m } = await getMessages();
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <div className="mb-1 flex items-center justify-between gap-3">
          <h1 className="text-lg font-semibold">{m.admin.login.title}</h1>
          <LanguageSwitcher />
        </div>
        <p className="mb-6 text-sm text-muted">{m.admin.login.description}</p>
        <LoginForm />
      </div>
    </main>
  );
}
