/**
 * Layout for the authenticated admin panel (`/admin/*`, route group `(panel)`).
 * AdminLayout({ children }) - requires an admin (requireAdminPage) and renders the header with navigation, realtime status, admin e-mail and logout.
 */
import Link from 'next/link';
import { env } from '@/lib/env';
import { requireAdminPage } from '@/modules/auth/admin';
import { logoutAction } from '../actions';
import { AdminNav } from './nav';
import { RealtimeRefresh } from './realtime-refresh';

export default async function AdminLayout({ children }: LayoutProps<'/admin'>) {
  const admin = await requireAdminPage();
  return (
    <div className="flex flex-1 flex-col">
      <header className="no-print border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-6">
            <Link href="/admin" className="font-semibold tracking-tight">
              BakePlan
            </Link>
            <AdminNav />
          </div>
          <div className="flex items-center gap-4 text-sm text-muted">
            <RealtimeRefresh url={env().NEXT_PUBLIC_SUPABASE_URL} anonKey={env().NEXT_PUBLIC_SUPABASE_ANON_KEY} />
            <span className="hidden sm:inline">{admin.email}</span>
            <form action={logoutAction}>
              <button type="submit" className="hover:text-ink">
                Odhlásit
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
    </div>
  );
}
