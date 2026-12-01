/**
 * Product photo uploads stored in Postgres (product_images) and served from PRODUCT_IMAGE_PATH.
 * - MAX_IMAGE_BYTES (2 MB per file), MAX_TOTAL_IMAGE_BYTES (50 MB in total; the database shares a small free-tier quota).
 * - detectImageType(bytes): JPEG/PNG/WebP from magic bytes, never from the name or browser type; SVG is rejected (scripts).
 * - saveProductImage(file): validates and stores an upload, returns its URL. Quota check and insert are atomic (advisory lock),
 *   so parallel uploads cannot exceed the cap.
 * - getProductImage(id): image content by UUID, or null.
 * - claimProductImage(url): on product save, confirms the upload still exists and renews its grace period, so a form left
 *   open for a day cannot point at a pruned image.
 * - pruneOrphanProductImages(): deletes uploads no product uses, after a one-day grace period.
 */
import 'server-only';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_TOTAL_IMAGE_BYTES = 50 * 1024 * 1024;
export const PRODUCT_IMAGE_PATH = '/api/product-images/';

type ImageType = 'image/jpeg' | 'image/png' | 'image/webp';

export function detectImageType(bytes: Uint8Array): ImageType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) return 'image/png';
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export async function saveProductImage(file: File): Promise<string> {
  if (file.size === 0) throw new AppError('VALIDATION_ERROR', 'Soubor je prázdný.');
  if (file.size > MAX_IMAGE_BYTES) throw new AppError('VALIDATION_ERROR', 'Obrázek může mít nejvýše 2 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = detectImageType(bytes);
  if (!type) throw new AppError('VALIDATION_ERROR', 'Nahrajte obrázek ve formátu JPEG, PNG nebo WebP.');
  const id = await db().begin(async (sql) => {
    await sql`select pg_advisory_xact_lock(hashtext('product_images_quota'))`;
    const [{ total }] = await sql<{ total: number }[]>`select coalesce(sum(byte_size), 0)::bigint::float8 as total from product_images`;
    if (total + bytes.length > MAX_TOTAL_IMAGE_BYTES) {
      throw new AppError('VALIDATION_ERROR', 'Úložiště obrázků je plné (50 MB). Nahrajte menší soubor; nepoužívané obrázky se automaticky smažou do druhého dne.');
    }
    const [row] = await sql<{ id: string }[]>`
      insert into product_images (content_type, byte_size, data) values (${type}, ${bytes.length}, ${Buffer.from(bytes)}) returning id`;
    return row.id;
  });
  return `${PRODUCT_IMAGE_PATH}${id}`;
}

export async function getProductImage(id: string): Promise<{ contentType: string; data: Buffer } | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const [row] = await db()<{ content_type: string; data: Buffer }[]>`select content_type, data from product_images where id = ${id}`;
  return row ? { contentType: row.content_type, data: row.data } : null;
}

export async function claimProductImage(url: string | null): Promise<void> {
  if (!url?.startsWith(PRODUCT_IMAGE_PATH)) return;
  const id = url.slice(PRODUCT_IMAGE_PATH.length);
  const result = await db()`update product_images set created_at = now() where id = ${id}`;
  if (result.count === 0) throw new AppError('VALIDATION_ERROR', 'Nahraný obrázek už není k dispozici, nahrajte ho prosím znovu.');
}

export async function pruneOrphanProductImages(): Promise<number> {
  const result = await db()`
    delete from product_images i
    where i.created_at < now() - interval '1 day'
      and not exists (select 1 from products p where p.image_url = ${PRODUCT_IMAGE_PATH} || i.id::text)`;
  return result.count;
}
