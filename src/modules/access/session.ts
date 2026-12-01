/**
 * Demo access session: a stateless, HMAC-signed cookie "<expiresAt>.<visitorId>.<signature>". Uses Web Crypto so it runs in
 * the proxy as well as in route handlers, and reads process.env directly (no zod) to stay lightweight in the proxy.
 * - DEMO_COOKIE: cookie name. demoAccessEnabled(): whether the demo gate is on.
 * - sessionTtlSeconds(): session lifetime from DEMO_SESSION_TTL_DAYS (default 7, max 90 days).
 * - createDemoSessionValue(now?): new signed cookie value with a random visitor id.
 * - verifyDemoSessionValue(value, now?): returns the visitor id when the cookie is authentic and not expired, else null.
 * - safeNextPath(value): only allows redirects to local paths after login (rejects "//" and "/\").
 */
export const DEMO_COOKIE = 'bp_demo';

export function demoAccessEnabled(): boolean {
  return process.env.DEMO_ACCESS_ENABLED !== 'false';
}

function secret(): string {
  const value = process.env.DEMO_SESSION_SECRET;
  if (!value || value.length < 32) throw new Error('DEMO_SESSION_SECRET must be set (min. 32 characters)');
  return value;
}

export function sessionTtlSeconds(): number {
  const days = Number(process.env.DEMO_SESSION_TTL_DAYS ?? '7');
  return Math.round((Number.isFinite(days) && days > 0 ? Math.min(days, 90) : 7) * 86_400);
}

async function sign(payload: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return base64url(new Uint8Array(signature));
}

export async function createDemoSessionValue(now = Date.now()): Promise<string> {
  const expiresAt = Math.floor(now / 1000) + sessionTtlSeconds();
  const visitorId = base64url(crypto.getRandomValues(new Uint8Array(16)));
  const payload = `${expiresAt}.${visitorId}`;
  return `${payload}.${await sign(payload)}`;
}

export async function verifyDemoSessionValue(value: string | undefined, now = Date.now()): Promise<string | null> {
  if (!value) return null;
  const parts = value.split('.');
  if (parts.length !== 3) return null;
  const [expiresAt, visitorId, signature] = parts;
  if (!/^\d+$/.test(expiresAt) || Number(expiresAt) * 1000 <= now) return null;
  const expected = await sign(`${expiresAt}.${visitorId}`);
  return constantTimeEqual(expected, signature) ? visitorId : null;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function safeNextPath(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/';
  return value;
}
