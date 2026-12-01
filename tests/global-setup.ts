/**
 * Vitest global setup for integration tests.
 * - default export setup(): recreates the database at TEST_DATABASE_URL (default `bakeplan_test`
 *   in the local Supabase Postgres) before every run, so tests never touch development data.
 * - createTestDatabase(databaseUrl): drops and recreates the database named in the URL, installs a
 *   minimal stand-in for Supabase's auth.jwt() (reads claims from `request.jwt.claims`), then applies
 *   all supabase/migrations in order and supabase/seed.sql. Also used by the E2E setup.
 * Notes: roles anon/authenticated exist cluster-wide in Supabase Postgres. When Postgres is not
 * reachable it only warns, so unit tests can still run.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';

export default async function setup() {
  await createTestDatabase(process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/bakeplan_test');
}

export async function createTestDatabase(databaseUrl: string): Promise<void> {
  const url = new URL(databaseUrl);
  const dbName = url.pathname.slice(1);
  const adminUrl = new URL(url);
  adminUrl.pathname = '/postgres';

  const admin = postgres(adminUrl.toString(), { max: 1, onnotice: () => undefined, connect_timeout: 3 });
  try {
    await admin`select 1`;
  } catch {
    console.warn('[tests] Postgres is not reachable – integration tests will fail. Run `npm run db:start`.');
    await admin.end();
    return;
  }
  await admin.unsafe(`drop database if exists ${dbName} with (force)`);
  await admin.unsafe(`create database ${dbName}`);
  await admin.end();

  const sql = postgres(url.toString(), { max: 1, onnotice: () => undefined });
  await sql.unsafe(`
    create schema if not exists auth;
    create or replace function auth.jwt() returns jsonb language sql stable as
      $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    grant usage on schema auth to anon, authenticated;
    grant usage on schema public to anon, authenticated;
  `);
  const dir = join(process.cwd(), 'supabase', 'migrations');
  for (const file of readdirSync(dir).sort()) await sql.unsafe(readFileSync(join(dir, file), 'utf8'));
  await sql.unsafe(readFileSync(join(process.cwd(), 'supabase', 'seed.sql'), 'utf8'));
  await sql.end();
}
