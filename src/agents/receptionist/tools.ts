/**
 * Shared receptionist agent tools: the only way an AI provider can read or change data. Each tool has an explicit
 * input schema, server-side validation, structured output with stable error codes, authorization (code + phone)
 * where personal data is involved, and idempotency for writes.
 *
 * - toolSchemas / toolDescriptions: zod input schema and Czech description per tool (getProducts, getProductDetails,
 *   getOpeningHours, checkAvailability, calculateReservationPrice, createReservation, findReservation,
 *   updateReservation, cancelReservation, endCall).
 * - toolDefinitions(): JSON Schemas (draft-7) for providers' function calling.
 * - isToolName(name): type guard for known tool names.
 * - executeTool(name, rawArgs, ctx): validates and runs a tool call coming from any provider; ctx = { sessionId, now }.
 *   Unknown tools and invalid input are rejected. Returns ToolOutcome: result for the model (never secrets or other
 *   customers' data) plus UI-only notice, endCall and reservationOutcome.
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
import { AppError, toErrorResult, type Result } from '@/lib/errors';
import { env } from '@/lib/env';
import { consumeRateLimit } from '@/lib/rate-limit';
import { formatCzk } from '@/lib/money';
import { db } from '@/lib/db';
import { listAvailableProducts, getProduct } from '@/modules/products/repository';
import { allergenLabels } from '@/modules/products/types';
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
}

export interface ToolOutcome {
  result: Result<unknown>;
  notice?: VoiceReservationNotice;
  endCall?: boolean;
  reservationOutcome?: { kind: 'reservation_created' | 'reservation_changed'; reservationId: string };
}

const date = z.iso.date().describe('Datum ve formátu RRRR-MM-DD');
const time = z.string().regex(/^\d{2}:\d{2}$/).describe('Čas vyzvednutí HH:MM');
const items = z
  .array(z.object({ productId: z.uuid().describe('productId z getProducts'), quantity: z.number().int().min(1).max(MAX_QUANTITY_PER_ITEM) }))
  .min(1)
  .max(30);
const verification = { code: z.string().min(6).max(10).describe('Rezervační kód (6 znaků)'), phone: z.string().min(9).max(20).describe('Telefon zákazníka') };
const confirmed = z.literal(true).describe('true pouze pokud zákazník výslovně potvrdil shrnutí');

export const toolSchemas = {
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

export type ToolName = keyof typeof toolSchemas;

export const toolDescriptions: Record<ToolName, string> = {
  getProducts: 'Seznam produktů, které lze rezervovat, s cenami.',
  getProductDetails: 'Detail produktu: popis, složení a alergeny.',
  getOpeningHours: 'Otevírací doba v daný den, zda lze na den rezervovat a dostupné časy vyzvednutí.',
  checkAvailability: 'Ověří, zda jsou požadovaná množství na daný den k dispozici.',
  calculateReservationPrice: 'Spočítá cenu položek.',
  createReservation: 'Vytvoří rezervaci. Volej až po výslovném potvrzení shrnutí zákazníkem.',
  findReservation: 'Dohledá rezervaci podle kódu a telefonního čísla.',
  updateReservation: 'Změní den, čas nebo položky rezervace (nahradí všechny položky). Vyžaduje kód, telefon a potvrzení.',
  cancelReservation: 'Zruší rezervaci. Vyžaduje kód, telefon a potvrzení.',
  endCall: 'Ukončí hovor po rozloučení.',
};

export function toolDefinitions(): { name: ToolName; description: string; parameters: Record<string, unknown> }[] {
  return (Object.keys(toolSchemas) as ToolName[]).map((name) => {
    const schema = z.toJSONSchema(toolSchemas[name], { target: 'draft-7' }) as Record<string, unknown>;
    delete schema.$schema;
    return { name, description: toolDescriptions[name], parameters: schema };
  });
}

export function isToolName(name: string): name is ToolName {
  return Object.hasOwn(toolSchemas, name);
}

export async function executeTool(name: string, rawArgs: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  if (!isToolName(name)) return { result: { ok: false, error: { code: 'VALIDATION_ERROR', message: `Neznámý nástroj ${name}` } } };
  const parsed = toolSchemas[name].safeParse(rawArgs ?? {});
  if (!parsed.success) {
    return {
      result: {
        ok: false,
        error: { code: 'VALIDATION_ERROR', message: 'Neplatné parametry nástroje.', details: { issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) } },
      },
    };
  }
  try {
    return await handlers[name](parsed.data as never, ctx);
  } catch (error) {
    return { result: toErrorResult(error) };
  }
}

type Handler<N extends ToolName> = (args: z.infer<(typeof toolSchemas)[N]>, ctx: ToolContext) => Promise<ToolOutcome>;

const ok = (data: unknown): ToolOutcome => ({ result: { ok: true, data } });

const handlers: { [N in ToolName]: Handler<N> } = {
  async getProducts() {
    const products = await listAvailableProducts();
    return ok(products.map((p) => ({ productId: p.id, name: p.name, price: formatCzk(p.priceMinor), description: p.description })));
  },

  async getProductDetails({ productId }) {
    const product = isUuid(productId) ? await getProduct(productId) : null;
    if (!product || product.archivedAt) throw new AppError('PRODUCT_NOT_FOUND');
    return ok({
      productId: product.id,
      name: product.name,
      price: formatCzk(product.priceMinor),
      description: product.description,
      ingredients: product.ingredients,
      allergens: product.allergens.map((a) => allergenLabels[a]),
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
      pickupTimes: slots.length ? `${slots[0]}–${slots[slots.length - 1]} po ${settings.pickupSlotMinutes} minutách` : null,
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
        return { productId: product.id, name: product.name, requested: line.quantity, available, sufficient: available >= line.quantity };
      }),
    });
  },

  async calculateReservationPrice({ items: requested }) {
    const products = await listAvailableProducts();
    const priced = priceItems(normalizeItems(requested), new Map(products.map((p) => [p.id, p])));
    return ok({
      items: priced.lines.map((l) => ({ name: l.productName, quantity: l.quantity, unitPrice: formatCzk(l.unitPriceMinor), total: formatCzk(l.lineTotalMinor) })),
      total: formatCzk(priced.totalMinor),
    });
  },

  async createReservation(args, ctx) {
    const idempotencyKey = `voice:${ctx.sessionId}:${hashOf({ d: args.pickupDate, t: args.pickupTime, i: normalizeItems(args.items), p: args.customerPhone })}`;
    const created = await createReservation(
      'voice',
      { pickupDate: args.pickupDate, pickupTime: args.pickupTime, items: args.items, customerName: args.customerName, customerPhone: args.customerPhone, idempotencyKey },
      { now: ctx.now, correlationId: ctx.sessionId },
    );
    return {
      result: { ok: true, data: { ...summary(created.reservation), message: 'Rezervace je vytvořená.' } },
      notice: notice('created', created.reservation, created.accessToken),
      reservationOutcome: { kind: 'reservation_created', reservationId: created.reservation.id },
    };
  },

  async findReservation({ code, phone }, ctx) {
    const reservation = await verify(code, phone, ctx);
    return ok(summary(reservation));
  },

  async updateReservation({ code, phone, pickupDate, pickupTime, items: requested }, ctx) {
    const current = await verify(code, phone, ctx);
    const updated = await updateReservation(current.id, { pickupDate, pickupTime, items: requested }, { now: ctx.now, correlationId: ctx.sessionId });
    return {
      result: { ok: true, data: { ...summary(updated), message: 'Rezervace je změněná.' } },
      notice: notice('updated', updated, null),
      reservationOutcome: { kind: 'reservation_changed', reservationId: updated.id },
    };
  },

  async cancelReservation({ code, phone }, ctx) {
    const current = await verify(code, phone, ctx);
    const cancelled = await cancelReservation(current.id, { kind: 'customer', channel: 'voice' }, { now: ctx.now, correlationId: ctx.sessionId });
    return {
      result: { ok: true, data: { ...summary(cancelled), message: 'Rezervace je zrušená.' } },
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

function summary(r: Reservation) {
  return {
    code: r.code,
    codeSpoken: spellCode(r.code),
    status: r.status,
    pickupDate: r.pickupDate,
    pickupTime: r.pickupTime,
    customerName: r.customerName,
    items: r.items.map((i) => ({ productId: i.productId, name: i.productName, quantity: i.quantity })),
    total: formatCzk(r.totalMinor),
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
