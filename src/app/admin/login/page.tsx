/**
 * Admin login page at `/admin/login`.
 * AdminLoginPage() - redirects a signed-in admin to /admin, otherwise renders LoginForm.
 */
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getAdmin } from '@/modules/auth/admin';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Přihlášení do administrace' };

export default async function AdminLoginPage() {
  if (await getAdmin()) redirect('/admin');
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <h1 className="mb-1 text-lg font-semibold">Administrace pekárny</h1>
        <p className="mb-6 text-sm text-muted">Přihlaste se e-mailem a heslem.</p>
        <LoginForm />
      </div>
    </main>
  );
}
