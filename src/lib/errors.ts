/**
 * Stable error codes shared by the web UI, API routes and agent tools. The AI agent receives the code, never a stack trace.
 * - errorMessages / ErrorCode: Czech user-facing message per code.
 * - AppError(code, message?, details?): domain error carrying a code.
 * - httpStatusFor: HTTP status per error code.
 * - Result<T>: { ok: true, data } | { ok: false, error }.
 * - toErrorResult(error): converts any error to a Result error; unexpected errors are logged and become INTERNAL_ERROR.
 */
export const errorMessages = {
  VALIDATION_ERROR: 'Zadané údaje nejsou platné.',
  UNAUTHORIZED: 'Pro tuto akci se musíte přihlásit.',
  FORBIDDEN: 'K této akci nemáte oprávnění.',
  RATE_LIMITED: 'Příliš mnoho pokusů. Zkuste to prosím za chvíli.',
  NOT_FOUND: 'Záznam nebyl nalezen.',
  PRODUCT_NOT_FOUND: 'Produkt nebyl nalezen.',
  PRODUCT_UNAVAILABLE: 'Produkt teď nelze rezervovat.',
  DATE_IN_PAST: 'Datum vyzvednutí je v minulosti.',
  DATE_TOO_FAR: 'Na tak vzdálené datum zatím rezervace nepřijímáme.',
  BAKERY_CLOSED: 'V tento den má pekárna zavřeno.',
  CUTOFF_PASSED: 'Rezervace na tento den už jsou uzavřené.',
  INVALID_PICKUP_TIME: 'Zvolený čas vyzvednutí není v otevírací době.',
  CAPACITY_EXCEEDED: 'Požadované množství už na tento den nemáme k dispozici.',
  CAPACITY_BELOW_RESERVED: 'Kapacitu nelze snížit pod množství již potvrzených rezervací.',
  RESERVATION_NOT_FOUND: 'Rezervace nebyla nalezena.',
  RESERVATION_NOT_MODIFIABLE: 'Tuto rezervaci už nelze měnit.',
  INVALID_STATUS_TRANSITION: 'Tuto změnu stavu nelze provést.',
  CONFLICT: 'Záznam mezitím změnil někdo jiný. Načtěte stránku znovu.',
  VOICE_DISABLED: 'AI recepční je momentálně vypnutá.',
  NO_PROVIDER_AVAILABLE: 'AI recepční teď není dostupná.',
  BUDGET_EXHAUSTED: 'AI recepční teď není dostupná.',
  CALL_LIMIT_REACHED: 'Všechny linky jsou obsazené. Zkuste to za chvíli.',
  SESSION_EXPIRED: 'Hovor byl ukončen.',
  PROVIDER_ERROR: 'Hlasová služba neodpověděla.',
  INTERNAL_ERROR: 'Něco se pokazilo. Zkuste to prosím znovu.',
} as const;

export type ErrorCode = keyof typeof errorMessages;

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message?: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message ?? errorMessages[code]);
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

export function toErrorResult(error: unknown): Extract<Result<never>, { ok: false }> {
  if (error instanceof AppError) {
    return { ok: false, error: { code: error.code, message: error.message, details: error.details } };
  }
  console.error(JSON.stringify({ level: 'error', msg: 'unexpected_error', error: String(error), stack: (error as Error)?.stack }));
  return { ok: false, error: { code: 'INTERNAL_ERROR', message: errorMessages.INTERNAL_ERROR } };
}
