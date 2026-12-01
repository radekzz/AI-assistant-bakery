#!/usr/bin/env node
/**
 * Creates (or updates) the demo administrator in Supabase Auth with app_metadata.role = 'admin'.
 * Credentials come from the environment, never from the repository:
 *   NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DEMO_ADMIN_EMAIL, DEMO_ADMIN_PASSWORD (min. 12 chars)
 * Usage: node --env-file=.env.local scripts/setup-admin.mjs
 * Notes: the admin role lives in app_metadata, which only the service role can change.
 */
import { createClient } from '@supabase/supabase-js';

const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceKey, DEMO_ADMIN_EMAIL: email, DEMO_ADMIN_PASSWORD: password } = process.env;

if (!url || !serviceKey || !email || !password) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DEMO_ADMIN_EMAIL or DEMO_ADMIN_PASSWORD');
  process.exit(1);
}
if (password.length < 12) {
  console.error('DEMO_ADMIN_PASSWORD must have at least 12 characters');
  process.exit(1);
}

const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const attributes = { password, email_confirm: true, app_metadata: { role: 'admin' } };

let existing = null;
for (let page = 1; !existing; page++) {
  const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
  if (error) throw error;
  existing = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase()) ?? null;
  if (data.users.length < 200) break;
}

const { error } = existing ? await supabase.auth.admin.updateUserById(existing.id, attributes) : await supabase.auth.admin.createUser({ email, ...attributes });
if (error) {
  console.error('Failed:', error.message);
  process.exit(1);
}
console.log(`${existing ? 'Updated' : 'Created'} admin user ${email}`);
