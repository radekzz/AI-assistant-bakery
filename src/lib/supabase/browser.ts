/**
 * - supabaseBrowser(url, anonKey): browser Supabase client, used only for Realtime change signals in the admin (RLS: admins only).
 */
'use client';
import { createBrowserClient } from '@supabase/ssr';

export function supabaseBrowser(url: string, anonKey: string) {
  return createBrowserClient(url, anonKey);
}
