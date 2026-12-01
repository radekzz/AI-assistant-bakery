/**
 * Product persistence; every write enqueues product events through the transactional outbox.
 * - mapProduct(row): DB row to Product.
 * - listAvailableProducts(sql?): products customers can reserve. listProductsForAdmin({ includeArchived }), getProduct(id, sql?).
 * - createProduct(input): inserts a product incl. its translations (products.translations), returns its id
 *   (duplicate name -> VALIDATION_ERROR).
 * - updateProduct(id, input, now?): updates a product incl. its translations (replaced as a whole; left out = kept); refuses lowering capacity below already reserved future quantities
 *   (CAPACITY_BELOW_RESERVED). It takes the same product row lock as reservations, so a capacity decrease and a concurrent
 *   reservation cannot both succeed beyond capacity. Emits buffer/capacity events when those changed.
 * - productNames(locale): Map productId -> name in the locale for every product (archived too; the Czech name when it
 *   has no translation); empty for 'cs', so Czech pages keep the snapshot names. Snapshot names are shown in other
 *   languages only for products deleted from the database.
 * - setProductArchived(id, archived): archived products disappear from the catalog; existing reservations keep their snapshots.
 */
import 'server-only';
import { db, type Sql } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { tx } from '@/i18n/server-text';
import { localDateOf } from '@/lib/time';
import type { Locale } from '@/i18n/config';
import { enqueueEvent } from '@/events/outbox';
import { publishAfterCommit } from '@/events/publisher';
import { getBakerySettings } from '@/modules/settings/repository';
import { localizeProduct, type Allergen, type Product, type ProductInput, type ProductTranslations } from './types';

interface ProductRow {
  id: string;
  name: string;
  description: string;
  price_minor: number;
  image_url: string | null;
  ingredients: string;
  allergens: string[];
  is_active: boolean;
  archived_at: Date | null;
  daily_capacity: number;
  buffer_type: 'fixed' | 'percentage';
  buffer_value: number;
  buffer_minimum: number;
  sort_order: number;
  translations: ProductTranslations | null;
}

export function mapProduct(row: ProductRow): Product {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    priceMinor: row.price_minor,
    imageUrl: row.image_url,
    ingredients: row.ingredients,
    allergens: row.allergens as Allergen[],
    isActive: row.is_active,
    archivedAt: row.archived_at,
    dailyCapacity: row.daily_capacity,
    bufferType: row.buffer_type,
    bufferValue: row.buffer_value,
    bufferMinimum: row.buffer_minimum,
    sortOrder: row.sort_order,
    translations: row.translations ?? {},
  };
}

export async function listAvailableProducts(sql: Sql = db()): Promise<Product[]> {
  const rows = await sql<ProductRow[]>`
    select * from products where is_active and archived_at is null order by sort_order, name`;
  return rows.map(mapProduct);
}

export async function listProductsForAdmin(options: { includeArchived: boolean }): Promise<Product[]> {
  const rows = await db()<ProductRow[]>`
    select * from products
    where ${options.includeArchived} or archived_at is null
    order by archived_at nulls first, sort_order, name`;
  return rows.map(mapProduct);
}

export async function getProduct(id: string, sql: Sql = db()): Promise<Product | null> {
  const [row] = await sql<ProductRow[]>`select * from products where id = ${id}`;
  return row ? mapProduct(row) : null;
}

export async function createProduct(input: ProductInput): Promise<string> {
  const { id, eventId } = await db().begin(async (sql) => {
    const [row] = await sql<{ id: string }[]>`
      insert into products (name, description, price_minor, image_url, ingredients, allergens, is_active,
                            daily_capacity, buffer_type, buffer_value, buffer_minimum, sort_order, translations)
      values (${input.name}, ${input.description}, ${input.priceMinor}, ${input.imageUrl}, ${input.ingredients},
              ${input.allergens}::text[], ${input.isActive}, ${input.dailyCapacity}, ${input.bufferType},
              ${input.bufferValue}, ${input.bufferMinimum}, ${input.sortOrder}, ${sql.json(input.translations ?? {})})
      returning id`.catch(rethrowUniqueName);
    const eventId = await enqueueEvent(sql, 'product.updated', { productId: row.id });
    return { id: row.id, eventId };
  });
  await publishAfterCommit([eventId]);
  return id;
}

export async function updateProduct(id: string, input: ProductInput, now = new Date()): Promise<void> {
  const settings = await getBakerySettings();
  const eventIds = await db().begin(async (sql) => {
    const [current] = await sql<ProductRow[]>`select * from products where id = ${id} for no key update`;
    if (!current) throw new AppError('PRODUCT_NOT_FOUND');

    if (input.dailyCapacity < current.daily_capacity) {
      const conflicts = await sql<{ pickup_date: string; reserved: number }[]>`
        select r.pickup_date, sum(ri.quantity)::int as reserved
        from reservation_items ri join reservations r on r.id = ri.reservation_id
        where ri.product_id = ${id} and r.status <> 'cancelled' and r.pickup_date >= ${localDateOf(now, settings.timezone)}
        group by r.pickup_date
        having sum(ri.quantity) > ${input.dailyCapacity}
        order by r.pickup_date`;
      if (conflicts.length > 0) {
        throw new AppError('CAPACITY_BELOW_RESERVED', undefined, {
          conflicts: conflicts.map((c) => ({ date: c.pickup_date, reserved: c.reserved })),
        });
      }
    }

    await sql`
      update products set
        name = ${input.name}, description = ${input.description}, price_minor = ${input.priceMinor},
        image_url = ${input.imageUrl}, ingredients = ${input.ingredients}, allergens = ${input.allergens}::text[],
        is_active = ${input.isActive}, daily_capacity = ${input.dailyCapacity}, buffer_type = ${input.bufferType},
        buffer_value = ${input.bufferValue}, buffer_minimum = ${input.bufferMinimum}, sort_order = ${input.sortOrder},
        translations = ${input.translations === undefined ? sql`translations` : sql.json(input.translations)}, updated_at = now()
      where id = ${id}`.catch(rethrowUniqueName);

    const ids = [await enqueueEvent(sql, 'product.updated', { productId: id })];
    if (input.bufferType !== current.buffer_type || input.bufferValue !== current.buffer_value || input.bufferMinimum !== current.buffer_minimum) {
      ids.push(await enqueueEvent(sql, 'production.buffer.updated', { productId: id }));
    }
    if (input.dailyCapacity !== current.daily_capacity) {
      ids.push(await enqueueEvent(sql, 'production.capacity.updated', { productId: id }));
    }
    return ids;
  });
  await publishAfterCommit(eventIds);
}

export async function setProductArchived(id: string, archived: boolean): Promise<void> {
  const eventId = await db().begin(async (sql) => {
    const result = await sql`
      update products set archived_at = ${archived ? sql`now()` : null}, is_active = ${!archived}, updated_at = now()
      where id = ${id}`;
    if (result.count === 0) throw new AppError('PRODUCT_NOT_FOUND');
    return enqueueEvent(sql, 'product.updated', { productId: id });
  });
  await publishAfterCommit([eventId]);
}

function rethrowUniqueName(error: unknown): never {
  if ((error as { code?: string }).code === '23505') {
    throw new AppError('VALIDATION_ERROR', tx('validation.productNameTaken'));
  }
  throw error;
}

export async function productNames(locale: Locale): Promise<Map<string, string>> {
  if (locale === 'cs') return new Map();
  const rows = await db()<ProductRow[]>`select * from products`;
  return new Map(rows.map((row) => [row.id, localizeProduct(mapProduct(row), locale).name]));
}
