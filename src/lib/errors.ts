/**
 * Stable error codes shared by the web UI, API routes and agent tools. The AI agent receives the code, never a stack trace.
 * - errorCodes / ErrorCode: every stable code; errorMessage(code, locale = 'cs'): the user-facing message per code.
 * - AppError(code, message?, details?): domain error carrying a code. message is an encoded translatable text
 *   (tx('validation.x') from '@/i18n/server-text') or a plain string; without it the code's default message is used.
 * - httpStatusFor: HTTP status per error code.
 * - Result<T>: { ok: true, data } | { ok: false, error }.
 * - toErrorResult(error, locale = 'cs'): converts any error to a Result error with the message translated to locale;
 *   unexpected errors are logged and become INTERNAL_ERROR.
 */
import { defaultLocale, type Locale } from '@/i18n/config';
import { localize, textFor, tx } from '@/i18n/server-text';

export const errorCodes = [
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'RATE_LIMITED',
  'NOT_FOUND',
  'PRODUCT_NOT_FOUND',
  'PRODUCT_UNAVAILABLE',
  'DATE_IN_PAST',
  'DATE_TOO_FAR',
  'BAKERY_CLOSED',
  'CUTOFF_PASSED',
  'INVALID_PICKUP_TIME',
  'CAPACITY_EXCEEDED',
  'CAPACITY_BELOW_RESERVED',
  'RESERVATION_NOT_FOUND',
  'RESERVATION_NOT_MODIFIABLE',
  'INVALID_STATUS_TRANSITION',
  'CONFLICT',
  'VOICE_DISABLED',
  'NO_PROVIDER_AVAILABLE',
  'BUDGET_EXHAUSTED',
  'CALL_LIMIT_REACHED',
  'SESSION_EXPIRED',
  'PROVIDER_ERROR',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof errorCodes)[number];

export const errorMessage = (code: ErrorCode, locale: Locale = defaultLocale): string => textFor(`error.${code}`, locale);

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message?: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message ?? tx(`error.${code}`));
    this.name = 'AppError';
  }
}

export const httpStatusFor: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  RATE_LIMITED: 429,
  NOT_FOUND: 404,
  PRODUCT_NOT_FOUND: 404,
  PRODUCT_UNAVAILABLE: 409,
  DATE_IN_PAST: 422,
  DATE_TOO_FAR: 422,
  BAKERY_CLOSED: 422,
  CUTOFF_PASSED: 422,
  INVALID_PICKUP_TIME: 422,
  CAPACITY_EXCEEDED: 409,
  CAPACITY_BELOW_RESERVED: 409,
  RESERVATION_NOT_FOUND: 404,
  RESERVATION_NOT_MODIFIABLE: 409,
  INVALID_STATUS_TRANSITION: 409,
  CONFLICT: 409,
  VOICE_DISABLED: 503,
  NO_PROVIDER_AVAILABLE: 503,
  BUDGET_EXHAUSTED: 503,
  CALL_LIMIT_REACHED: 503,
  SESSION_EXPIRED: 410,
  PROVIDER_ERROR: 502,
  INTERNAL_ERROR: 500,
};

export type Result<T> = { ok: true; data: T } | { ok: false; error: { code: ErrorCode; message: string; details?: Record<string, unknown> } };

export function toErrorResult(error: unknown, locale: Locale = defaultLocale): Extract<Result<never>, { ok: false }> {
  if (error instanceof AppError) {
    return { ok: false, error: { code: error.code, message: localize(error.message, locale), details: error.details } };
  }
  console.error(JSON.stringify({ level: 'error', msg: 'unexpected_error', error: String(error), stack: (error as Error)?.stack }));
  return { ok: false, error: { code: 'INTERNAL_ERROR', message: errorMessage('INTERNAL_ERROR', locale) } };
}
