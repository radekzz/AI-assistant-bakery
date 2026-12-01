/**
 * Helpers for API route handlers.
 * - handle(fn): wraps a route handler and maps domain errors to stable JSON error responses (messages in the request's locale cookie).
 * - ok(data, init?): JSON success response { ok: true, data }.
 * - assertSameOrigin(): CSRF protection for state-changing JSON APIs; the Origin must match the (forwarded) host.
 * - clientIp(): client IP from x-forwarded-for / x-real-ip.
 * - visitorKey(): stable anonymous visitor key (hash of the demo session id; IP + user agent when the demo gate is disabled).
 *   Defense in depth: the demo cookie is verified again here, not only in the proxy.
 * - rateLimit(key, limit, windowSeconds): throws RATE_LIMITED when the limit is exceeded.
 * - readJson(request, maxBytes = 64000): parses the JSON body with a size limit; throws VALIDATION_ERROR.
 */
import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { cookies, headers } from 'next/headers';
import { AppError, httpStatusFor, toErrorResult } from './errors';
import { LOCALE_COOKIE, toLocale } from '@/i18n/config';
import { tx } from '@/i18n/server-text';
import { sha256 } from './crypto';
import { consumeRateLimit } from './rate-limit';
import { DEMO_COOKIE, demoAccessEnabled, verifyDemoSessionValue } from '@/modules/access/session';

export function handle<C>(fn: (request: NextRequest, context: C) => Promise<Response>) {
  return async (request: NextRequest, context: C): Promise<Response> => {
    try {
      return await fn(request, context);
    } catch (error) {
      const result = toErrorResult(error, toLocale(request.cookies.get(LOCALE_COOKIE)?.value));
      return NextResponse.json(result, { status: httpStatusFor[result.error.code] });
    }
  };
}

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ ok: true, data }, init);
}

export async function assertSameOrigin(): Promise<void> {
  const h = await headers();
  const origin = h.get('origin');
  const host = h.get('x-forwarded-host') ?? h.get('host');
  if (!origin || !host || new URL(origin).host !== host) throw new AppError('FORBIDDEN');
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown';
}

export async function visitorKey(): Promise<string> {
  if (demoAccessEnabled()) {
    const visitor = await verifyDemoSessionValue((await cookies()).get(DEMO_COOKIE)?.value);
    if (!visitor) throw new AppError('UNAUTHORIZED');
    return sha256(`visitor:${visitor}`);
  }
  const h = await headers();
  return sha256(`visitor:${await clientIp()}:${h.get('user-agent') ?? ''}`);
}

export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<void> {
  if (!(await consumeRateLimit(key, limit, windowSeconds))) throw new AppError('RATE_LIMITED');
}

export async function readJson(request: NextRequest, maxBytes = 64_000): Promise<unknown> {
  const text = await request.text();
  if (text.length > maxBytes) throw new AppError('VALIDATION_ERROR', tx('validation.requestTooLarge'));
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError('VALIDATION_ERROR');
  }
}
