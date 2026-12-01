/**
 * Playwright global setup: recreates the E2E database (createTestDatabase with E2E_DATABASE_URL),
 * opens every weekday 07:00-18:00 with no closed dates so tests do not depend on the current day,
 * and fails early when DEMO_ADMIN_EMAIL / DEMO_ADMIN_PASSWORD are missing.
 */
import postgres from 'postgres';
import { createTestDatabase } from '../global-setup';
import { E2E_DATABASE_URL } from '../../playwright.config';

export default async function globalSetup() {
  await createTestDatabase(E2E_DATABASE_URL);
  const sql = postgres(E2E_DATABASE_URL, { max: 1 });
  await sql`update bakery_settings set opening_hours = ${sql.json(
    Object.fromEntries(['1', '2', '3', '4', '5', '6', '7'].map((d) => [d, { open: '07:00', close: '18:00' }])),
  )}, closed_dates = '{}'`;
  await sql.end();
  if (!process.env.DEMO_ADMIN_EMAIL || !process.env.DEMO_ADMIN_PASSWORD) {
    throw new Error('DEMO_ADMIN_EMAIL / DEMO_ADMIN_PASSWORD missing – run `npm run setup:admin` with .env.local first');
  }
}
