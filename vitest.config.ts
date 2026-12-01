/**
 * Vitest configuration for unit and integration tests (tests/unit, tests/integration).
 * Env: TEST_DATABASE_URL (default: local Supabase Postgres, database `bakeplan_test`).
 * Notes: `server-only` is aliased to an empty stub because tests run on the server anyway.
 * Files run sequentially since integration tests share one database. The fake AI keys only
 * mark providers as configured; tests never call the real APIs.
 */
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/bakeplan_test';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'server-only': fileURLToPath(new URL('./tests/server-only-stub.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    globalSetup: ['tests/global-setup.ts'],
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: TEST_DATABASE_URL,
      APP_SECRET: 'test-app-secret-test-app-secret-test-app-secret',
      DEMO_ACCESS_ENABLED: 'true',
      DEMO_ACCESS_PASSWORD: 'test-password',
      DEMO_SESSION_SECRET: 'test-session-secret-test-session-secret-123',
      NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key',
      BAKERY_TIMEZONE: 'Europe/Prague',
      GEMINI_API_KEY: 'test-gemini-key',
      OPENAI_API_KEY: 'test-openai-key',
    },
  },
});
