/** E2E test (mobile project, Pixel 7): home, reservation wizard and call page work without horizontal scroll. */
import { expect, test } from '@playwright/test';
import { enterDemo } from './helpers';

test('customer pages are usable on a mobile viewport', async ({ page }) => {
  await enterDemo(page);
  const noHorizontalScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

  await expect(page.getByRole('link', { name: 'Rezervovat online' })).toBeVisible();
  expect(await noHorizontalScroll()).toBe(true);

  await page.getByRole('link', { name: 'Rezervovat online' }).click();
  await page.locator('fieldset button').first().click();
  await page.getByRole('button', { name: 'Pokračovat' }).click();
  await expect(page.getByLabel('Počet – Rohlík')).toBeVisible();
  await page.getByRole('button', { name: 'Více – Rohlík' }).click();
  await expect(page.getByLabel('Počet – Rohlík')).toHaveValue('1');
  expect(await noHorizontalScroll()).toBe(true);

  await page.goto('/zavolat');
  await expect(page.getByRole('button', { name: 'Zavolat' })).toBeVisible();
  await expect(page.getByText('AI asistentka')).toBeVisible();
  expect(await noHorizontalScroll()).toBe(true);
});
