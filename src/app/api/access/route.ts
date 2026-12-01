/**
 * Route handler for `/api/access`: the demo password gate (plain HTML form POST, works without JavaScript).
 * POST(request) - form fields `password` and `next`; on success sets the demo session cookie and redirects to `next`, otherwise redirects back to /access with `error=invalid|rate`.
 * Notes: brute-force protection per IP plus a global ceiling (both stored in Postgres).
 */
import { NextResponse, type NextRequest } from 'next/server';
import { clientIp } from '@/lib/api';
import { safeEqual } from '@/lib/crypto';
import { env } from '@/lib/env';
import { consumeRateLimit } from '@/lib/rate-limit';
import { createDemoSessionValue, DEMO_COOKIE, safeNextPath, sessionTtlSeconds } from '@/modules/access/session';

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const password = String(form.get('password') ?? '');
  const next = safeNextPath(String(form.get('next') ?? '/'));
  const back = (error: string) => NextResponse.redirect(new URL(`/access?error=${error}&next=${encodeURIComponent(next)}`, request.url), 303);

  const ip = await clientIp();
  const [perIp, global] = await Promise.all([consumeRateLimit(`demo-login:${ip}`, 10, 900), consumeRateLimit('demo-login:global', 300, 900)]);
  if (!perIp || !global) return back('rate');

  const expected = env().DEMO_ACCESS_PASSWORD;
  if (!expected || !safeEqual(password, expected)) return back('invalid');

  const response = NextResponse.redirect(new URL(next, request.url), 303);
  response.cookies.set(DEMO_COOKIE, await createDemoSessionValue(), {
    httpOnly: true,
    secure: env().NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: sessionTtlSeconds(),
  });
  return response;
}
