/**
 * Server-side crypto helpers.
 * - sha256(value): hex SHA-256 hash.
 * - deriveAccessToken(idempotencyKey): unguessable 256-bit customer access token (HMAC with APP_SECRET). Only its hash is
 *   stored; deriving it lets an idempotent retry of the same submission receive the same token again.
 * - generateReservationCode(): random 6-character code without 0/O/1/I, so it is easy to dictate over the phone.
 * - safeEqual(a, b): constant-time string comparison.
 */
import 'server-only';
import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { env } from './env';

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function deriveAccessToken(idempotencyKey: string): string {
  return createHmac('sha256', env().APP_SECRET).update(`reservation-access:${idempotencyKey}`).digest('base64url');
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateReservationCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(sha256(a));
  const right = Buffer.from(sha256(b));
  return timingSafeEqual(left, right);
}
