/**
 * Server-side admin authorization. getUser() validates the JWT with Supabase Auth (not just the cookie), and the admin role
 * lives in app_metadata, which users cannot change themselves.
 * - getAdmin(): current admin user or null.
 * - requireAdminPage(): for pages; redirects to /admin/login when not an admin.
 * - requireAdmin(): for server actions and API routes; throws UNAUTHORIZED.
 */
import 'server-only';
import { redirect } from 'next/navigation';
import { AppError } from '@/lib/errors';
import { supabaseServer } from '@/lib/supabase/server';

export interface AdminUser {
  id: string;
  email: string;
}

export async function getAdmin(): Promise<AdminUser | null> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  if (data.user.app_metadata?.role !== 'admin') return null;
  return { id: data.user.id, email: data.user.email ?? '' };
}

export async function requireAdminPage(): Promise<AdminUser> {
  const admin = await getAdmin();
  if (!admin) redirect('/admin/login');
  return admin;
}

export async function requireAdmin(): Promise<AdminUser> {
  const admin = await getAdmin();
  if (!admin) throw new AppError('UNAUTHORIZED');
  return admin;
}
