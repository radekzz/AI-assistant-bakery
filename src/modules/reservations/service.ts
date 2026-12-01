/**
 * Reservation Service: the single entry point for every reservation channel (online form, AI receptionist tools, staff admin).
 * - createReservation(source, input, ctx?): validates and stores a reservation; source = 'online' | 'voice' | 'manual'.
 *   Needs an e-mail or phone (online requires e-mail, its only copy of the code; voice requires phone). Idempotent by
 *   idempotencyKey ('voice:' prefix reserved for voice); a replay must match the original request or fails with CONFLICT.
 *   input.locale (default 'cs') is stored as the reservation's language; validation issue texts in the error details are
 *   in that language, error messages are translatable texts (tx keys, resolved by toErrorResult).
 * - updateReservation(id, input, ctx?): changes a confirmed reservation before the cutoff; existing products keep their snapshot price.
 * - cancelReservation(id, actor, ctx?): idempotent cancel; customers are bound by the cutoff.
 * - markReservationStatus(id, 'collected' | 'no_show'): staff only; does not reduce production (already baked).
 * - getReservationById(id, sql?), getReservationByAccessToken(token), listReservations(filter, limit?).
 * - findReservationByCodeAndContact(code, contact) / findReservationByCodeAndPhone(code, phone): customer lookup; the short
 *   code alone is never enough, the e-mail or phone must match as well.
 * - reservedQuantities(sql, date, productIds, excludeReservationId): reserved quantity per product (non-cancelled).
 * - newIdempotencyKey(), accessTokenFor(id): recreates the access link token (derived, never stored).
 * - quoteReservation(items, reservationId): server-side price quote for the review step (snapshot prices for existing items).
 * Notes:
 * - Concurrency: each write locks the affected product rows (FOR NO KEY UPDATE, in id order to avoid deadlocks) before counting
 *   reserved quantities, so concurrent reservations of a product are serialized and cannot exceed capacity. FOR NO KEY UPDATE
 *   (not FOR UPDATE) keeps the planner's foreign-key checks (FOR KEY SHARE on products) from waiting on us: no lock cycle.
 * - The idempotency key is checked after taking the locks so a concurrent duplicate sees the committed first attempt.
 * - assertPlansOpen holds a share lock on the day's production_plans row (the planner takes FOR UPDATE): either the closing
 *   run sees the reservation or the reservation sees the closed plan and refuses, even if the cutoff later moved.
 */
import 'server-only';
import { randomUUID } from 'node:crypto';
import { db, type Sql, type Tx } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { toLocale, type Locale } from '@/i18n/config';
import { localize, textFor, tx } from '@/i18n/server-text';
import { localizeProduct, type ProductTranslations } from '@/modules/products/types';
import { deriveAccessToken, generateReservationCode, sha256 } from '@/lib/crypto';
import { enqueueEvent } from '@/events/outbox';
import { publishAfterCommit } from '@/events/publisher';
import { getBakerySettings } from '@/modules/settings/repository';
import type { BakerySettings } from '@/modules/settings/types';
import {
  assertDateBookable,
  assertPickupTime,
  bookableDates,
  canCustomerModify,
  normalizeItems,
  normalizePhone,
  priceItems,
  type PricedProduct,
  type RequestedItem,
} from './rules';
import {
  createReservationSchema,
  updateReservationSchema,
  type Actor,
  type CreateReservationInput,
  type Reservation,
  type ReservationSource,
  type ReservationStatus,
  type UpdateReservationInput,
} from './types';
import type { z } from 'zod';

interface Context {
  now?: Date;
  correlationId?: string;
}

export interface CreatedReservation {
  reservation: Reservation;
  accessToken: string;
  replayed: boolean;
}

export async function createReservation(source: ReservationSource, rawInput: CreateReservationInput, ctx: Context = {}): Promise<CreatedReservation> {
  const input = validate(createReservationSchema, rawInput, toLocale(rawInput?.locale));
  const now = ctx.now ?? new Date();
  const settings = await getBakerySettings();
  const phone = input.customerPhone === undefined ? null : normalizePhone(input.customerPhone);
  if (input.customerPhone !== undefined && !phone) throw new AppError('VALIDATION_ERROR', tx('validation.phoneInvalid'));
  if (!phone && !input.customerEmail) throw new AppError('VALIDATION_ERROR', tx('validation.contactRequired'));
  if (source === 'online' && !input.customerEmail) throw new AppError('VALIDATION_ERROR', tx('validation.emailRequired'));
  if (source === 'voice' && !phone) throw new AppError('VALIDATION_ERROR', tx('validation.phoneInvalid'));

  if (input.idempotencyKey.startsWith('voice:') !== (source === 'voice')) throw new AppError('VALIDATION_ERROR');
  assertDateBookable(input.pickupDate, settings, now);
  assertPickupTime(input.pickupDate, input.pickupTime, settings);
  const items = normalizeItems(input.items);
  const accessToken = deriveAccessToken(input.idempotencyKey);

  const result = await db().begin(async (sql) => {
    const products = await lockProducts(sql, items.map((i) => i.productId));
    await assertPlansOpen(sql, [input.pickupDate], settings, now);

    const existing = await findByIdempotencyKey(sql, input.idempotencyKey);
    if (existing) {
      if (existing.customer_phone !== phone || existing.customer_email !== (input.customerEmail ?? null) || existing.pickup_date !== input.pickupDate) {
        throw new AppError('CONFLICT');
      }
      return { id: existing.id, eventId: null };
    }

    assertProductsReservable(items, products);
    await assertCapacity(sql, input.pickupDate, items, products, null);
    const { lines, totalMinor } = priceItems(items, products);

    const [row] = await sql<{ id: string }[]>`
      insert into reservations (code, access_token_hash, source, pickup_date, pickup_time, customer_name, customer_phone, customer_email, total_minor, idempotency_key, locale)
      values (${await uniqueCode(sql)}, ${sha256(accessToken)}, ${source}, ${input.pickupDate}, ${input.pickupTime},
              ${input.customerName}, ${phone}, ${input.customerEmail ?? null}, ${totalMinor}, ${input.idempotencyKey}, ${input.locale})
      returning id`;
    await insertItems(sql, row.id, lines);
    const eventId = await enqueueEvent(sql, 'reservation.created', { reservationId: row.id, pickupDate: input.pickupDate }, ctx.correlationId);
    return { id: row.id, eventId };
  });

  if (result.eventId) await publishAfterCommit([result.eventId]);
  const reservation = await getReservationById(result.id);
  if (!reservation) throw new AppError('INTERNAL_ERROR');
  return { reservation, accessToken, replayed: result.eventId === null };
}

export async function updateReservation(reservationId: string, rawInput: UpdateReservationInput, ctx: Context = {}): Promise<Reservation> {
  const input = validate(updateReservationSchema, rawInput);
  const now = ctx.now ?? new Date();
  const settings = await getBakerySettings();
  const phone = input.customerPhone === undefined ? undefined : normalizePhone(input.customerPhone);
  if (phone === null) throw new AppError('VALIDATION_ERROR', tx('validation.phoneInvalid'));
  const items = normalizeItems(input.items);

  const eventId = await db().begin(async (sql) => {
    const current = await lockReservation(sql, reservationId);
    if (input.expectedVersion !== undefined && input.expectedVersion !== current.version) throw new AppError('CONFLICT');
    assertModifiable(current, settings, now);
    assertDateBookable(input.pickupDate, settings, now);
    assertPickupTime(input.pickupDate, input.pickupTime, settings);

    const currentItems = await sql<{ product_id: string; unit_price_minor: number; product_name: string }[]>`
      select product_id, unit_price_minor, product_name from reservation_items where reservation_id = ${reservationId}`;
    const productIds = [...new Set([...items.map((i) => i.productId), ...currentItems.map((i) => i.product_id)])];
    const products = await lockProducts(sql, productIds);
    await assertPlansOpen(sql, [current.pickup_date, input.pickupDate], settings, now);

    const snapshotPrices = new Map(currentItems.map((i) => [i.product_id, i.unit_price_minor]));
    const newItems = items.filter((item) => !snapshotPrices.has(item.productId));
    assertProductsReservable(newItems, products);
    const priced = new Map<string, PricedProduct>(
      [...products.values()].map((p) => [p.id, { ...p, priceMinor: snapshotPrices.get(p.id) ?? p.priceMinor }]),
    );

    await assertCapacity(sql, input.pickupDate, items, products, reservationId);
    const { lines, totalMinor } = priceItems(items, priced);

    await sql`
      update reservations set
        pickup_date = ${input.pickupDate}, pickup_time = ${input.pickupTime},
        customer_name = ${input.customerName ?? current.customer_name}, customer_phone = ${phone ?? current.customer_phone},
        customer_email = coalesce(${input.customerEmail ?? null}, customer_email),
        total_minor = ${totalMinor}, version = version + 1, updated_at = now()
      where id = ${reservationId}`;
    await sql`delete from reservation_items where reservation_id = ${reservationId}`;
    await insertItems(sql, reservationId, lines);

    return enqueueEvent(
      sql,
      'reservation.updated',
      { reservationId, pickupDate: input.pickupDate, previousPickupDate: current.pickup_date === input.pickupDate ? null : current.pickup_date },
      ctx.correlationId,
    );
  });

  await publishAfterCommit([eventId]);
  return (await getReservationById(reservationId))!;
}

export async function cancelReservation(reservationId: string, actor: Actor, ctx: Context = {}): Promise<Reservation> {
  const now = ctx.now ?? new Date();
  const settings = await getBakerySettings();
  const eventId = await db().begin(async (sql) => {
    const current = await lockReservation(sql, reservationId);
    if (current.status === 'cancelled') return null;
    if (actor.kind === 'customer') assertModifiable(current, settings, now);
    else if (current.status !== 'confirmed') throw new AppError('INVALID_STATUS_TRANSITION');
    await sql`update reservations set status = 'cancelled', cancelled_at = now(), version = version + 1, updated_at = now() where id = ${reservationId}`;
    return enqueueEvent(sql, 'reservation.cancelled', { reservationId, pickupDate: current.pickup_date }, ctx.correlationId);
  });
  if (eventId) await publishAfterCommit([eventId]);
  return (await getReservationById(reservationId))!;
}

export async function markReservationStatus(reservationId: string, status: Extract<ReservationStatus, 'collected' | 'no_show'>): Promise<Reservation> {
  const eventId = await db().begin(async (sql) => {
    const current = await lockReservation(sql, reservationId);
    if (current.status === status) return null;
    if (current.status !== 'confirmed') throw new AppError('INVALID_STATUS_TRANSITION');
    await sql`
      update reservations set status = ${status}, collected_at = ${status === 'collected' ? sql`now()` : null},
             version = version + 1, updated_at = now()
      where id = ${reservationId}`;
    return enqueueEvent(sql, 'reservation.updated', { reservationId, pickupDate: current.pickup_date, previousPickupDate: null });
  });
  if (eventId) await publishAfterCommit([eventId]);
  return (await getReservationById(reservationId))!;
}

export async function getReservationById(id: string, sql: Sql = db()): Promise<Reservation | null> {
  const [row] = await sql<ReservationRow[]>`${reservationSelect(sql)} where r.id = ${id} group by r.id`;
  return row ? mapReservation(row) : null;
}

export async function getReservationByAccessToken(token: string): Promise<Reservation | null> {
  if (token.length < 20 || token.length > 100) return null;
  const sql = db();
  const [row] = await sql<ReservationRow[]>`${reservationSelect(sql)} where r.access_token_hash = ${sha256(token)} group by r.id`;
  return row ? mapReservation(row) : null;
}

export async function findReservationByCodeAndContact(code: string, contact: string): Promise<Reservation | null> {
  const value = contact.trim();
  if (value.includes('@')) {
    const normalizedCode = code.trim().toUpperCase().replace(/[\s-]/g, '');
    const email = value.toLowerCase();
    if (!/^[A-Z0-9]{6}$/.test(normalizedCode) || email.length > 254) return null;
    const sql = db();
    const [row] = await sql<ReservationRow[]>`
      ${reservationSelect(sql)} where r.code = ${normalizedCode} and r.customer_email = ${email} group by r.id`;
    return row ? mapReservation(row) : null;
  }
  return findReservationByCodeAndPhone(code, value);
}

export async function findReservationByCodeAndPhone(code: string, phoneInput: string): Promise<Reservation | null> {
  const phone = normalizePhone(phoneInput);
  const normalizedCode = code.trim().toUpperCase().replace(/[\s-]/g, '');
  if (!phone || !/^[A-Z0-9]{6}$/.test(normalizedCode)) return null;
  const sql = db();
  const [row] = await sql<ReservationRow[]>`
    ${reservationSelect(sql)} where r.code = ${normalizedCode} and r.customer_phone = ${phone} group by r.id`;
  return row ? mapReservation(row) : null;
}

export interface ReservationFilter {
  date?: string;
  status?: ReservationStatus;
  source?: ReservationSource;
}

export async function listReservations(filter: ReservationFilter, limit = 200): Promise<Reservation[]> {
  const sql = db();
  const rows = await sql<ReservationRow[]>`
    ${reservationSelect(sql)}
    where (${filter.date ?? null}::date is null or r.pickup_date = ${filter.date ?? null}::date)
      and (${filter.status ?? null}::text is null or r.status = ${filter.status ?? null})
      and (${filter.source ?? null}::text is null or r.source = ${filter.source ?? null})
    group by r.id
    order by ${filter.date ? sql`r.pickup_date, r.pickup_time, r.created_at` : sql`r.pickup_date desc, r.pickup_time, r.created_at`}
    limit ${limit}`;
  return rows.map(mapReservation);
}

export async function reservedQuantities(sql: Sql, date: string, productIds: string[], excludeReservationId: string | null): Promise<Map<string, number>> {
  const rows = await sql<{ product_id: string; reserved: number }[]>`
    select ri.product_id, sum(ri.quantity)::int as reserved
    from reservation_items ri join reservations r on r.id = ri.reservation_id
    where r.pickup_date = ${date} and r.status <> 'cancelled' and ri.product_id = any(${productIds}::uuid[])
      and (${excludeReservationId}::uuid is null or r.id <> ${excludeReservationId}::uuid)
    group by ri.product_id`;
  return new Map(rows.map((r) => [r.product_id, r.reserved]));
}

function validate<S extends z.ZodType>(schema: S, value: unknown, locale: Locale = 'cs'): z.infer<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new AppError('VALIDATION_ERROR', undefined, { issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${localize(i.message, locale)}`) });
  }
  return parsed.data;
}

interface LockedProduct extends PricedProduct {
  translations: ProductTranslations;
  isActive: boolean;
  archived: boolean;
  dailyCapacity: number;
}

async function lockProducts(sql: Tx, ids: string[]): Promise<Map<string, LockedProduct>> {
  const rows = await sql<
    { id: string; name: string; price_minor: number; is_active: boolean; archived: boolean; daily_capacity: number; translations: ProductTranslations | null }[]
  >`
    select id, name, price_minor, is_active, archived_at is not null as archived, daily_capacity, translations
    from products where id = any(${ids}::uuid[]) order by id for no key update`;
  return new Map(
    rows.map((r) => [
      r.id,
      {
        id: r.id,
        name: r.name,
        priceMinor: r.price_minor,
        isActive: r.is_active,
        archived: r.archived,
        dailyCapacity: r.daily_capacity,
        translations: r.translations ?? {},
      },
    ]),
  );
}

function assertProductsReservable(items: RequestedItem[], products: Map<string, LockedProduct>): void {
  for (const item of items) {
    const product = products.get(item.productId);
    if (!product) throw new AppError('PRODUCT_NOT_FOUND', undefined, { productId: item.productId });
    if (!product.isActive || product.archived) {
      throw new AppError('PRODUCT_UNAVAILABLE', tx('validation.productUnavailable', { name: product.name, nameEn: englishName(product) }), { productId: product.id });
    }
  }
}

async function assertCapacity(sql: Tx, date: string, items: RequestedItem[], products: Map<string, LockedProduct>, excludeReservationId: string | null) {
  const reserved = await reservedQuantities(sql, date, items.map((i) => i.productId), excludeReservationId);
  const shortages = items
    .map((item) => {
      const product = products.get(item.productId)!;
      const available = Math.max(product.dailyCapacity - (reserved.get(item.productId) ?? 0), 0);
      return { productId: item.productId, productName: product.name, requested: item.quantity, available };
    })
    .filter((line) => line.requested > line.available);
  if (shortages.length > 0) {
    const list = (locale: Locale) =>
      shortages
        .map((s) => textFor('validation.shortageItem', locale, { name: locale === 'en' ? englishName(products.get(s.productId)!) : s.productName, available: s.available }))
        .join(', ');
    throw new AppError('CAPACITY_EXCEEDED', tx('validation.capacityShortage', { items: list('cs'), itemsEn: list('en') }), { shortages });
  }
}

function englishName(product: LockedProduct): string {
  return localizeProduct({ name: product.name, description: '', ingredients: '', translations: product.translations }, 'en').name;
}

interface LockedReservation {
  id: string;
  status: ReservationStatus;
  pickup_date: string;
  customer_name: string;
  customer_phone: string | null;
  version: number;
}

async function assertPlansOpen(sql: Tx, dates: string[], settings: BakerySettings, now: Date): Promise<void> {
  for (const date of [...new Set(dates)].sort()) {
    await sql`insert into production_plans (plan_date) values (${date}) on conflict do nothing`;
    const [plan] = await sql<{ closed_at: Date | null }[]>`select closed_at from production_plans where plan_date = ${date} for share`;
    if (plan?.closed_at) {
      const nextAvailableDate = bookableDates(settings, now).find((d) => d > date) ?? null;
      throw new AppError('CUTOFF_PASSED', undefined, { nextAvailableDate });
    }
  }
}

async function lockReservation(sql: Tx, id: string): Promise<LockedReservation> {
  const [row] = await sql<LockedReservation[]>`
    select id, status, pickup_date, customer_name, customer_phone, version from reservations where id = ${id} for update`;
  if (!row) throw new AppError('RESERVATION_NOT_FOUND');
  return row;
}

function assertModifiable(current: LockedReservation, settings: BakerySettings, now: Date) {
  if (!canCustomerModify({ status: current.status, pickupDate: current.pickup_date }, settings, now)) {
    throw new AppError('RESERVATION_NOT_MODIFIABLE');
  }
}

async function findByIdempotencyKey(
  sql: Tx,
  key: string,
): Promise<{ id: string; customer_phone: string | null; customer_email: string | null; pickup_date: string } | null> {
  const [row] = await sql<{ id: string; customer_phone: string | null; customer_email: string | null; pickup_date: string }[]>`
    select id, customer_phone, customer_email, pickup_date from reservations where idempotency_key = ${key}`;
  return row ?? null;
}

async function uniqueCode(sql: Tx): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateReservationCode();
    const [taken] = await sql`select 1 from reservations where code = ${code}`;
    if (!taken) return code;
  }
  throw new AppError('INTERNAL_ERROR');
}

async function insertItems(sql: Tx, reservationId: string, lines: ReturnType<typeof priceItems>['lines']) {
  await sql`
    insert into reservation_items ${sql(
      lines.map((line) => ({
        reservation_id: reservationId,
        product_id: line.productId,
        product_name: line.productName,
        unit_price_minor: line.unitPriceMinor,
        quantity: line.quantity,
      })),
    )}`;
}

interface ReservationRow {
  id: string;
  code: string;
  source: ReservationSource;
  status: ReservationStatus;
  pickup_date: string;
  pickup_time: string;
  customer_name: string;
  customer_phone: string | null;
  customer_email: string | null;
  locale: Locale;
  confirmation_email_sent_at: Date | null;
  total_minor: number;
  version: number;
  created_at: Date;
  items: { productId: string; productName: string; unitPriceMinor: number; quantity: number }[];
}

function reservationSelect(sql: Sql) {
  return sql`
    select r.id, r.code, r.source, r.status, r.pickup_date, to_char(r.pickup_time, 'HH24:MI') as pickup_time,
           r.customer_name, r.customer_phone, r.customer_email, r.locale, r.confirmation_email_sent_at, r.total_minor, r.version, r.created_at,
           coalesce(json_agg(json_build_object(
             'productId', ri.product_id, 'productName', ri.product_name,
             'unitPriceMinor', ri.unit_price_minor, 'quantity', ri.quantity) order by ri.product_name)
             filter (where ri.product_id is not null), '[]') as items
    from reservations r left join reservation_items ri on ri.reservation_id = r.id`;
}

function mapReservation(row: ReservationRow): Reservation {
  return {
    id: row.id,
    code: row.code,
    source: row.source,
    status: row.status,
    pickupDate: row.pickup_date,
    pickupTime: row.pickup_time,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerEmail: row.customer_email,
    locale: row.locale,
    confirmationEmailSentAt: row.confirmation_email_sent_at,
    totalMinor: row.total_minor,
    version: row.version,
    createdAt: row.created_at,
    items: row.items,
  };
}

export const newIdempotencyKey = () => randomUUID();

export async function accessTokenFor(reservationId: string): Promise<string | null> {
  const [row] = await db()<{ idempotency_key: string }[]>`select idempotency_key from reservations where id = ${reservationId}`;
  return row ? deriveAccessToken(row.idempotency_key) : null;
}

export async function quoteReservation(items: RequestedItem[], reservationId: string | null): Promise<ReturnType<typeof priceItems>> {
  const sql = db();
  const normalized = normalizeItems(items);
  const products = await sql<{ id: string; name: string; price_minor: number }[]>`
    select id, name, price_minor from products where id = any(${normalized.map((i) => i.productId)}::uuid[])`;
  const snapshots = reservationId
    ? await sql<{ product_id: string; unit_price_minor: number }[]>`
        select product_id, unit_price_minor from reservation_items where reservation_id = ${reservationId}`
    : [];
  const snapshotPrices = new Map(snapshots.map((s) => [s.product_id, s.unit_price_minor]));
  return priceItems(
    normalized,
    new Map(products.map((p) => [p.id, { id: p.id, name: p.name, priceMinor: snapshotPrices.get(p.id) ?? p.price_minor }])),
  );
}
