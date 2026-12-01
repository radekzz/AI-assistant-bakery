/**
 * E2E tests of the admin area (serial, one logged-in page): admin login and dashboard, manual
 * reservation by staff updating the production plan, an online customer reservation appearing in
 * the admin, product buffer edits (incl. photo upload served publicly with a safe content type)
 * recalculating the plan, and voice provider configuration with automatic budget fallback
 * (exhausting the Economy budget switches provider without a deploy; the API enforces the same), and switching
 * the admin to English and back to Czech with the language switcher.
 * Notes: beforeAll PUTs /api/inngest so the Inngest Dev Server registers functions before the first
 * event. The planner runs asynchronously (outbox -> Inngest -> worker), so expectPlanQuantity
 * reloads until the value matches. The plan checks use the first
 * bookable day offered by the wizard (data-date), so they work at any time of day, also after the closing-time cutoff.
 */
import { expect, test, type Page } from '@playwright/test';
import { loginAdmin, reserveOnline } from './helpers';

test.describe.configure({ mode: 'serial' });

let page: Page;

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  expect((await page.request.put('/api/inngest')).ok()).toBe(true);
  await loginAdmin(page);
});

test.afterAll(async () => page.close());

async function expectPlanQuantity(product: string, column: number, value: string) {
  await expect(async () => {
    await page.reload();
    await expect(page.getByRole('row', { name: new RegExp(product) }).getByRole('cell').nth(column)).toHaveText(value, { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
}

let pickupDate = '';

test('admin login shows the dashboard', async () => {
  await expect(page.getByText('Rezervace na dnes')).toBeVisible();
  await expect(page.getByText('AI recepční')).toBeVisible();
});

test('staff creates a manual reservation and the production plan updates', async () => {
  await page.goto('/admin/rezervace/nova');
  pickupDate = (await page.locator('fieldset button').first().getAttribute('data-date'))!;
  await page.locator('fieldset button').first().click();
  await page.getByRole('button', { name: 'Pokračovat' }).click();
  await page.getByLabel('Počet – Žitný chléb').fill('7');
  await page.getByRole('button', { name: 'Pokračovat' }).click();
  await page.getByLabel('Čas vyzvednutí').selectOption({ index: 3 });
  await page.getByRole('button', { name: 'Pokračovat' }).click();
  await page.getByLabel('Jméno').fill('Pan Telefonický');
  await page.getByLabel('Telefon').fill('603 111 222');
  await page.getByRole('button', { name: 'Pokračovat' }).click();
  await page.getByRole('button', { name: 'Vytvořit rezervaci' }).click();
  await expect(page.getByText('Rezervace byla vytvořena.')).toBeVisible();
  await expect(page.getByText('Ručně')).toBeVisible();

  await page.goto('/admin/rezervace?date=all&source=manual');
  await expect(page.getByRole('row', { name: /Pan Telefonický/ })).toBeVisible();

  await page.goto(`/admin/vyroba?date=${pickupDate}`);
  await expectPlanQuantity('Žitný chléb', 1, '7');
  await expectPlanQuantity('Žitný chléb', 4, '17');
});

test('online reservation from the customer site appears in the admin', async ({ browser }) => {
  const customer = await browser.newPage();
  await customer.goto('/');
  await customer.getByLabel('Heslo').fill('e2e-demo-password');
  await customer.getByRole('button', { name: 'Vstoupit' }).click();
  await reserveOnline(customer, 'Bageta', 3, 'Zákaznice Online');
  await customer.close();

  await page.goto('/admin/rezervace?date=all&source=online');
  await expect(page.getByRole('row', { name: /Zákaznice Online/ })).toBeVisible();
  await page.getByRole('row', { name: /Zákaznice Online/ }).getByRole('link').click();
  await page.getByRole('button', { name: 'Vyzvednuto', exact: true }).click();
  await expect(page.getByText('Vyzvednutá', { exact: true })).toBeVisible();
});

test('product buffer update recalculates the plan', async () => {
  await page.goto('/admin/produkty');
  await page.getByRole('link', { name: 'Žitný chléb' }).click();
  await page.getByLabel('Rezerva pro volný prodej').selectOption('percentage');
  await page.getByLabel('Rezerva (%)').fill('100');
  await page.getByLabel('Minimální rezerva (ks)').fill('0');
  await page.locator('#image-file').setInputFiles('tests/e2e/fixtures/pixel.png');
  await expect(page.getByAltText('Náhled obrázku produktu')).toHaveAttribute('src', /\/api\/product-images\//);
  await page.getByRole('button', { name: 'Uložit' }).click();
  await expect(page.getByText('Uloženo. Výrobní plán se přepočítá automaticky.')).toBeVisible();
  const imageUrl = await page.getByAltText('Náhled obrázku produktu').getAttribute('src');
  const image = await page.request.get(imageUrl!, { headers: { cookie: '' } });
  expect(image.status()).toBe(200);
  expect(image.headers()['content-type']).toBe('image/png');

  await page.goto(`/admin/vyroba?date=${pickupDate}`);
  await expectPlanQuantity('Žitný chléb', 4, '14');
});

test('provider configuration and automatic budget fallback', async () => {
  await page.goto('/admin/nastaveni');
  await expect(page.getByText('Nový hovor by nyní obsloužil:')).toBeVisible();
  await expect(page.getByText('Economy · Prohlížeč + Gemini')).toBeVisible();

  await page.getByLabel('Denní limit (USD)').first().fill('0');
  await page.getByRole('button', { name: 'Uložit nastavení recepční' }).click();
  await expect(page.getByText('Uloženo. Změny platí pro nové hovory.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Standard · OpenAI STT → LLM → TTS')).toBeVisible();
  await expect(page.getByText('Přeskočen Economy: Vyčerpaný rozpočet')).toBeVisible();

  const response = await page.request.post('/api/voice/sessions', {
    headers: { origin: 'http://localhost:3100' },
    data: { capabilities: { microphone: true, speechRecognition: true, speechSynthesis: true, mediaRecorder: true, webrtc: true }, exclude: [] },
  });
  const body = await response.json();
  expect(body.ok).toBe(true);
  expect(body.session.providerId).toBe('openai-pipeline');
  await page.request.post(`/api/voice/sessions/${body.session.sessionId}/end`, { headers: { origin: 'http://localhost:3100' }, data: { status: 'completed' } });

  await page.getByLabel('Povolen').nth(1).uncheck();
  await page.getByRole('button', { name: 'Uložit nastavení recepční' }).click();
  await expect(page.getByText('Uloženo. Změny platí pro nové hovory.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Přeskočen Standard: Vypnuto')).toBeVisible();
});

test('admin switches to English and back to Czech', async () => {
  await page.goto('/admin/vyroba');
  const nav = page.getByRole('navigation', { name: 'Administrace' });
  await expect(nav.getByRole('link', { name: 'Výrobní plán' })).toBeVisible();

  await page.getByRole('button', { name: 'EN', exact: true }).click();
  const englishNav = page.getByRole('navigation', { name: 'Administration' });
  await expect(englishNav.getByRole('link', { name: 'Production plan' })).toBeVisible();
  await expect(englishNav.getByRole('link', { name: 'Reservations' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Production plan' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();

  await page.goto('/admin/nastaveni');
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await expect(page.getByText('A new call would now be handled by:')).toBeVisible();

  await page.getByRole('button', { name: 'CZ', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Nastavení', exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Výrobní plán' })).toBeVisible();
});
