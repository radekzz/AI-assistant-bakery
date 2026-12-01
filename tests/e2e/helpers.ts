/**
 * Playwright helpers shared by E2E specs.
 * - enterDemo(page, next = '/'): opens `next`, passes the demo access gate with E2E_DEMO_PASSWORD.
 * - loginAdmin(page): enters the demo via /admin and logs in with DEMO_ADMIN_EMAIL / DEMO_ADMIN_PASSWORD.
 * - reserveOnline(page, product, quantity, name?, email?): walks through the /rezervace wizard
 *   (first date, product quantity, third pickup time, contact) and returns the reservation code.
 * - firstPickupDateLabel(page): label of the first pickup date button in the wizard.
 */
import { expect, type Page } from '@playwright/test';
import { E2E_DEMO_PASSWORD } from '../../playwright.config';

export async function enterDemo(page: Page, next = '/') {
  await page.goto(next);
  await expect(page).toHaveURL(/\/access/);
  await page.getByLabel('Heslo').fill(E2E_DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Vstoupit' }).click();
  await expect(page).not.toHaveURL(/\/access/);
}

export async function loginAdmin(page: Page) {
  await enterDemo(page, '/admin');
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.getByLabel('E-mail').fill(process.env.DEMO_ADMIN_EMAIL!);
  await page.getByLabel('Heslo').fill(process.env.DEMO_ADMIN_PASSWORD!);
  await page.getByRole('button', { name: 'Přihlásit' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}

export async function reserveOnline(page: Page, product: string, quantity: number, name = 'Eliška E2E', email = 'eliska.e2e@example.cz') {
  await page.goto('/rezervace');
  await page.locator('fieldset button').first().click();
  await page.getByRole('button', { name: 'Pokračovat' }).click();
  await page.getByLabel(`Počet – ${product}`).fill(String(quantity));
  await page.getByRole('button', { name: 'Pokračovat' }).click();
  await page.getByLabel('Čas vyzvednutí').selectOption({ index: 2 });
  await page.getByRole('button', { name: 'Pokračovat' }).click();
  await page.getByLabel('Jméno').fill(name);
  await page.getByLabel('E-mail').fill(email);
  await page.getByRole('button', { name: 'Pokračovat' }).click();
  await expect(page.getByText('Celkem k úhradě při vyzvednutí')).toBeVisible();
  await page.getByRole('button', { name: 'Potvrdit rezervaci' }).click();
  await expect(page.getByText('Rezervace je potvrzená')).toBeVisible();
  return (await page.getByTestId('reservation-code').textContent())!.trim();
}

export async function firstPickupDateLabel(page: Page): Promise<string> {
  return (await page.locator('fieldset button').first().textContent())!.trim();
}
