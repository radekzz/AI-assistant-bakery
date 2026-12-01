/**
 * Shared receptionist agent tools: the only way an AI provider can read or change data. Each tool has an explicit
 * input schema, server-side validation, structured output with stable error codes, authorization (code + phone)
 * where personal data is involved, and idempotency for writes.
 *
 * - toolSchemas: zod input schema per tool (getProducts, getProductDetails, getOpeningHours, checkAvailability,
 *   calculateReservationPrice, createReservation, findReservation, updateReservation, cancelReservation, endCall),
 *   with Czech field descriptions; toolSchemasFor(locale) the same schemas with field descriptions in the locale.
 * - toolDescriptions(locale = 'cs'): description per tool in the locale.
 * - toolDefinitions(locale = 'cs'): JSON Schemas (draft-7) for providers' function calling, texts in the locale.
 * - isToolName(name): type guard for known tool names.
 * - executeTool(name, rawArgs, ctx): validates and runs a tool call coming from any provider; ctx = { sessionId, now,
 *   locale? ('cs' default, the language of the call) }. Unknown tools and invalid input are rejected. Returns
 *   ToolOutcome: result for the model (never secrets or other customers' data) plus UI-only notice, endCall and
 *   reservationOutcome. Product texts, allergens, prices, messages and codeSpoken are in the call's locale, and a
 *   created reservation remembers it.
 *
 * Notes: createReservation derives its idempotency key from the session and content, so a repeated tool call cannot
 * create a duplicate. Code + phone verification counts every attempt atomically before the lookup (parallel ones too),
 * limited to MAX_FAILED_VERIFICATIONS_PER_CALL per call, so guessing is capped and a correct guess after the limit is
 * refused as well (a legitimate call needs one or two attempts). The model sees only a reservation summary (no phone
 * number, no token); codeSpoken tells it to read the code character by character with short pauses.
 */
import 'server-only';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { defaultLocale, type Locale } from '@/i18n/config';
import { localize, textFor } from '@/i18n/server-text';
import { AppError, toErrorResult, type Result } from '@/lib/errors';
import { env } from '@/lib/env';
import { consumeRateLimit } from '@/lib/rate-limit';
import { formatCzk } from '@/lib/money';
import { db } from '@/lib/db';
import { listAvailableProducts, getProduct, productNames } from '@/modules/products/repository';
import { allergenLabel, localizeProduct } from '@/modules/products/types';
import { getBakerySettings } from '@/modules/settings/repository';
import { assertDateBookable, hoursFor, nextBookableDate, normalizeItems, pickupSlots, priceItems } from '@/modules/reservations/rules';
import {
  cancelReservation,
  createReservation,
  findReservationByCodeAndPhone,
  reservedQuantities,
  updateReservation,
} from '@/modules/reservations/service';
import { MAX_QUANTITY_PER_ITEM, type Reservation } from '@/modules/reservations/types';
import { spellCode } from '@/voice/speech-text';
import type { VoiceReservationNotice } from '@/voice/types';
import { MAX_FAILED_VERIFICATIONS_PER_CALL } from './guardrails';

export interface ToolContext {
  sessionId: string;
  now: Date;
  locale?: Locale;
}

export interface ToolOutcome {
  result: Result<unknown>;
  notice?: VoiceReservationNotice;
  endCall?: boolean;
  reservationOutcome?: { kind: 'reservation_created' | 'reservation_changed'; reservationId: string };
}

export function toolSchemasFor(locale: Locale) {
  const t = (key: Parameters<typeof textFor>[0]) => textFor(key, locale);
  const date = z.iso.date().describe(t('voice.field.date'));
  const time = z.string().regex(/^\d{2}:\d{2}$/).describe(t('voice.field.time'));
  const items = z
    .array(z.object({ productId: z.uuid().describe(t('voice.field.productId')), quantity: z.number().int().min(1).max(MAX_QUANTITY_PER_ITEM) }))
    .min(1)
    .max(30);
  const verification = { code: z.string().min(6).max(10).describe(t('voice.field.code')), phone: z.string().min(9).max(20).describe(t('voice.field.phone')) };
  const confirmed = z.literal(true).describe(t('voice.field.confirmed'));
  return {
    getProducts: z.object({}),
    getProductDetails: z.object({ productId: z.string() }),
    getOpeningHours: z.object({ date }),
    checkAvailability: z.object({ date, items }),
    calculateReservationPrice: z.object({ items }),
    createReservation: z.object({
      pickupDate: date,
      pickupTime: time,
      items,
      customerName: z.string().min(2).max(80),
      customerPhone: z.string().min(9).max(20),
      customerConfirmed: confirmed,
    }),
    findReservation: z.object(verification),
    updateReservation: z.object({ ...verification, pickupDate: date, pickupTime: time, items, customerConfirmed: confirmed }),
    cancelReservation: z.object({ ...verification, customerConfirmed: confirmed }),
    endCall: z.object({}),
  } as const;
}

export const toolSchemas = toolSchemasFor(defaultLocale);

export type ToolName = keyof typeof toolSchemas;

const toolNames = Object.keys(toolSchemas) as ToolName[];

export function toolDescriptions(locale: Locale = defaultLocale): Record<ToolName, string> {
  return Object.fromEntries(toolNames.map((name) => [name, textFor(`voice.tool.${name}`, locale)])) as Record<ToolName, string>;
}

export function toolDefinitions(locale: Locale = defaultLocale): { name: ToolName; description: string; parameters: Record<string, unknown> }[] {
  const schemas = toolSchemasFor(locale);
  const descriptions = toolDescriptions(locale);
  return toolNames.map((name) => {
    const schema = z.toJSONSchema(schemas[name], { target: 'draft-7' }) as Record<string, unknown>;
    delete schema.$schema;
    return { name, description: descriptions[name], parameters: schema };
  });
}

export function isToolName(name: string): name is ToolName {
  return Object.hasOwn(toolSchemas, name);
}

export async function executeTool(name: string, rawArgs: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  const locale = ctx.locale ?? defaultLocale;
  if (!isToolName(name)) return { result: { ok: false, error: { code: 'VALIDATION_ERROR', message: textFor('voice.unknownTool', locale, { name }) } } };
  const parsed = toolSchemas[name].safeParse(rawArgs ?? {});
  if (!parsed.success) {
    return {
      result: {
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: textFor('voice.invalidToolInput', locale),
          details: { issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${localize(i.message, locale)}`) },
        },
      },
    };
  }
  try {
    return await handlers[name](parsed.data as never, { ...ctx, locale });
  } catch (error) {
    return { result: toErrorResult(error, locale) };
  }
}

type Handler<N extends ToolName> = (args: z.infer<(typeof toolSchemas)[N]>, ctx: Required<ToolContext>) => Promise<ToolOutcome>;

const ok = (data: unknown): ToolOutcome => ({ result: { ok: true, data } });

const handlers: { [N in ToolName]: Handler<N> } = {
  async getProducts(_args, { locale }) {
    const products = await listAvailableProducts();
    return ok(
      products.map((p) => {
        const texts = localizeProduct(p, locale);
        return { productId: p.id, name: texts.name, price: formatCzk(p.priceMinor, locale), description: texts.description };
      }),
    );
  },

  async getProductDetails({ productId }, { locale }) {
    const product = isUuid(productId) ? await getProduct(productId) : null;
    if (!product || product.archivedAt) throw new AppError('PRODUCT_NOT_FOUND');
    const texts = localizeProduct(product, locale);
    return ok({
      productId: product.id,
      name: texts.name,
      price: formatCzk(product.priceMinor, locale),
      description: texts.description,
      ingredients: texts.ingredients,
      allergens: product.allergens.map((a) => allergenLabel(a, locale)),
      reservable: product.isActive,
    });
  },

  async getOpeningHours({ date }, ctx) {
    const settings = await getBakerySettings();
    const hours = hoursFor(date, settings);
    let bookable = true;
    let reason: string | null = null;
    try {
      assertDateBookable(date, settings, ctx.now);
    } catch (error) {
      bookable = false;
      reason = error instanceof AppError ? error.code : 'INTERNAL_ERROR';
    }
    const slots = pickupSlots(date, settings);
    return ok({
      date,
      open: hours ? `${hours.open}–${hours.close}` : null,
      closed: !hours,
      reservationsAccepted: bookable,
      reason,
      pickupTimes: slots.length
        ? textFor('voice.pickupTimes', ctx.locale, { from: slots[0], to: slots[slots.length - 1], minutes: settings.pickupSlotMinutes })
        : null,
      nextAvailableDate: bookable ? date : nextBookableDate(settings, ctx.now),
    });
  },

  async checkAvailability({ date, items: requested }, ctx) {
    const settings = await getBakerySettings();
    assertDateBookable(date, settings, ctx.now);
    const lines = normalizeItems(requested);
    const products = await listAvailableProducts();
    const reserved = await reservedQuantities(db(), date, lines.map((l) => l.productId), null);
    return ok({
      date,
      items: lines.map((line) => {
        const product = products.find((p) => p.id === line.productId);
        if (!product) return { productId: line.productId, available: 0, sufficient: false, error: 'PRODUCT_UNAVAILABLE' };
        const available = Math.max(product.dailyCapacity - (reserved.get(product.id) ?? 0), 0);
        return { productId: product.id, name: localizeProduct(product, ctx.locale).name, requested: line.quantity, available, sufficient: available >= line.quantity };
      }),
    });
  },

  async calculateReservationPrice({ items: requested }, { locale }) {
    const products = await listAvailableProducts();
    const byId = new Map(products.map((p) => [p.id, p]));
    const priced = priceItems(normalizeItems(requested), byId);
    return ok({
      items: priced.lines.map((l) => {
        const product = byId.get(l.productId);
        return {
          name: product ? localizeProduct(product, locale).name : l.productName,
          quantity: l.quantity,
          unitPrice: formatCzk(l.unitPriceMinor, locale),
          total: formatCzk(l.lineTotalMinor, locale),
        };
      }),
      total: formatCzk(priced.totalMinor, locale),
    });
  },

  async createReservation(args, ctx) {
    const idempotencyKey = `voice:${ctx.sessionId}:${hashOf({ d: args.pickupDate, t: args.pickupTime, i: normalizeItems(args.items), p: args.customerPhone })}`;
    const created = await createReservation(
      'voice',
      {
        pickupDate: args.pickupDate,
        pickupTime: args.pickupTime,
        items: args.items,
        customerName: args.customerName,
        customerPhone: args.customerPhone,
        idempotencyKey,
        locale: ctx.locale,
      },
      { now: ctx.now, correlationId: ctx.sessionId },
    );
    return {
      result: { ok: true, data: { ...(await summary(created.reservation, ctx.locale)), message: textFor('voice.reservationCreated', ctx.locale) } },
      notice: notice('created', created.reservation, created.accessToken),
      reservationOutcome: { kind: 'reservation_created', reservationId: created.reservation.id },
    };
  },

  async findReservation({ code, phone }, ctx) {
    const reservation = await verify(code, phone, ctx);
    return ok(await summary(reservation, ctx.locale));
  },

  async updateReservation({ code, phone, pickupDate, pickupTime, items: requested }, ctx) {
    const current = await verify(code, phone, ctx);
    const updated = await updateReservation(current.id, { pickupDate, pickupTime, items: requested }, { now: ctx.now, correlationId: ctx.sessionId });
    return {
      result: { ok: true, data: { ...(await summary(updated, ctx.locale)), message: textFor('voice.reservationUpdated', ctx.locale) } },
      notice: notice('updated', updated, null),
      reservationOutcome: { kind: 'reservation_changed', reservationId: updated.id },
    };
  },

  async cancelReservation({ code, phone }, ctx) {
    const current = await verify(code, phone, ctx);
    const cancelled = await cancelReservation(current.id, { kind: 'customer', channel: 'voice' }, { now: ctx.now, correlationId: ctx.sessionId });
    return {
      result: { ok: true, data: { ...(await summary(cancelled, ctx.locale)), message: textFor('voice.reservationCancelled', ctx.locale) } },
      notice: notice('cancelled', cancelled, null),
      reservationOutcome: { kind: 'reservation_changed', reservationId: cancelled.id },
    };
  },

  async endCall() {
    return { result: { ok: true, data: { ended: true } }, endCall: true };
  },
};

async function verify(code: string, phone: string, ctx: ToolContext): Promise<Reservation> {
  if (!(await consumeRateLimit(`voice-verify:${ctx.sessionId}`, MAX_FAILED_VERIFICATIONS_PER_CALL, 3600, ctx.now))) throw new AppError('RATE_LIMITED');
  const reservation = await findReservationByCodeAndPhone(code, phone);
  if (!reservation) throw new AppError('RESERVATION_NOT_FOUND');
  return reservation;
}

async function summary(r: Reservation, locale: Locale) {
  const names = await productNames(locale);
  return {
    code: r.code,
    codeSpoken: spellCode(r.code, locale),
    status: r.status,
    pickupDate: r.pickupDate,
    pickupTime: r.pickupTime,
    customerName: r.customerName,
    items: r.items.map((i) => ({ productId: i.productId, name: names.get(i.productId) ?? i.productName, quantity: i.quantity })),
    total: formatCzk(r.totalMinor, locale),
  };
}

function notice(kind: VoiceReservationNotice['kind'], r: Reservation, accessToken: string | null): VoiceReservationNotice {
  return {
    kind,
    code: r.code,
    pickupDate: r.pickupDate,
    pickupTime: r.pickupTime,
    totalMinor: r.totalMinor,
    manageUrl: accessToken ? `${env().NEXT_PUBLIC_APP_URL}/rezervace/${accessToken}` : null,
  };
}

function hashOf(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 32);
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
