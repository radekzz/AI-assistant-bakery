/**
 * Playwright E2E configuration. Runs a production build on port 3100 against a separate
 * `bakeplan_e2e` database and a separate Inngest Dev Server (port 8290), so development data
 * is never touched. Projects: `desktop` (all specs except mobile) and `mobile` (mobile.spec.ts).
 * Exports E2E_DATABASE_URL (env E2E_DATABASE_URL or local default) and E2E_DEMO_PASSWORD.
 * Notes: Supabase Auth (local) is shared; the admin user comes from `npm run setup:admin`.
 * The fake AI keys only mark providers as configured; E2E tests never start a real AI call.
 * The build goes to .next-e2e (NEXT_DIST_DIR) so it can run while `npm run start` serves the dev app from .next.
 */
import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');

const PORT = 3100;
const INNGEST_PORT = 8290;
export const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/bakeplan_e2e';
export const E2E_DEMO_PASSWORD = 'e2e-demo-password';

const appEnv = {
  ...(process.env as Record<string, string>),
  NODE_ENV: 'production',
  NEXT_DIST_DIR: '.next-e2e',
  DATABASE_URL: E2E_DATABASE_URL,
  NEXT_PUBLIC_APP_URL: `http://localhost:${PORT}`,
  DEMO_ACCESS_ENABLED: 'true',
  DEMO_ACCESS_PASSWORD: E2E_DEMO_PASSWORD,
  INNGEST_DEV: `http://localhost:${INNGEST_PORT}`,
  GEMINI_API_KEY: 'e2e-fake-key',
  OPENAI_API_KEY: 'e2e-fake-key',
};

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure', locale: 'cs-CZ', timezoneId: 'Europe/Prague' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: /mobile\.spec\.ts/ },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /mobile\.spec\.ts/ },
  ],
  webServer: [
    {
      command: `npx --yes inngest-cli@latest dev -p ${INNGEST_PORT} --connect-gateway-port 8291 --connect-gateway-grpc-port 50062 --connect-executor-grpc-port 50063 -u http://localhost:${PORT}/api/inngest --no-discovery`,
      url: `http://localhost:${INNGEST_PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `npm run build && npx next start -p ${PORT}`,
      url: `http://localhost:${PORT}/access`,
      env: appEnv,
      reuseExistingServer: false,
      timeout: 400_000,
    },
  ],
});
