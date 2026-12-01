/**
 * E2E tests of the customer site: the demo access gate protects every page (plus robots.txt and
 * X-Robots-Tag noindex), a wrong demo password is rejected, a customer creates an online
 * reservation, receives the confirmation e-mail with the code (local Mailpit, delivered via
 * Inngest), cancels it and can look it up only with the code plus matching e-mail or phone, and
 * unauthorized API calls are refused (no demo cookie 401, foreign origin/CSRF 403, foreign session
 * 404, demo visitors are not admins).
 */
import { expect, test } from '@playwright/test';
import { enterDemo, reserveOnline } from './helpers';

test('demo access gate protects the whole platform', async ({ page }) => {
  for (const path of ['/', '/rezervace', '/zavolat', '/admin']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/access/);
  }
  await expect(page.getByRole('heading', { name: 'BakePlan – demo' })).toBeVisible();
  const robots = await page.request.get('/robots.txt');
  expect(await robots.text()).toContain('Disallow: /');
  expect((await page.request.get('/access')).headers()['x-robots-tag']).toContain('noindex');
});

test('invalid demo password is rejected', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Heslo').fill('wrong-password');
  await page.getByRole('button', { name: 'Vstoupit' }).click();
  await expect(page.getByText('Nesprávné heslo.')).toBeVisible();
  await expect(page).toHaveURL(/\/access/);
});

test('customer creates an online reservation and can cancel it', async ({ page }) => {
  await enterDemo(page);
  await expect(page.getByRole('heading', { name: 'Naše pečivo' })).toBeVisible();
  const email = `e2e-${Date.now()}@example.cz`;
  const code = await reserveOnline(page, 'Kváskový chléb', 2, 'Eliška E2E', email);
  expect(code).toMatch(/^[A-Z0-9]{6}$/);
  await expect(page.getByText(`posíláme na ${email}`)).toBeVisible();

  await expect
    .poll(
      async () => {
        const response = await fetch(`http://127.0.0.1:54324/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
        const body = (await response.json()) as { messages?: { Subject: string }[] };
        return body.messages?.[0]?.Subject ?? '';
      },
      { timeout: 20_000 },
    )
    .toContain(code);

  await page.getByRole('link', { name: 'Spravovat rezervaci' }).click();
  await expect(page.getByRole('heading', { name: `Rezervace ${code}` })).toBeVisible();
  await page.getByRole('button', { name: 'Zrušit rezervaci' }).click();
  await page.getByRole('button', { name: 'Ano, zrušit' }).click();
  await expect(page.getByText('Rezervace je zrušená.')).toBeVisible();
  await expect(page.getByText('Zrušená', { exact: true })).toBeVisible();

  await page.goto('/rezervace/vyhledat');
  await page.getByLabel('Rezervační kód').fill(code);
  await page.getByLabel('E-mail nebo telefon').fill('someone-else@example.cz');
  await page.getByRole('button', { name: 'Najít rezervaci' }).click();
  await expect(page.getByText('nenašli')).toBeVisible();
  await page.getByLabel('E-mail nebo telefon').fill(email);
  await page.getByRole('button', { name: 'Najít rezervaci' }).click();
  await expect(page.getByRole('heading', { name: `Rezervace ${code}` })).toBeVisible();
});

test('unauthorized API access is refused', async ({ page, request }) => {
  const anonymous = await request.post('/api/voice/sessions', { data: {} });
  expect(anonymous.status()).toBe(401);

  await enterDemo(page);
  const crossOrigin = await page.request.post('/api/voice/sessions', {
    headers: { origin: 'https://evil.example' },
    data: { capabilities: { microphone: true, speechRecognition: true, speechSynthesis: true, mediaRecorder: true, webrtc: true } },
  });
  expect(crossOrigin.status()).toBe(403);
  const foreign = await page.request.post('/api/voice/sessions/00000000-0000-4000-8000-000000000000/end', {
    headers: { origin: 'http://localhost:3100' },
    data: { status: 'completed' },
  });
  expect(foreign.status()).toBe(404);

  await page.goto('/admin');
  await expect(page).toHaveURL(/\/admin\/login/);
});
