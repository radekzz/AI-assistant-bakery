/**
 * Integration tests of product images: format detection from content (not name or browser type),
 * storing, serving and linking an upload to a product, rejecting SVG disguised as PNG, empty and
 * oversized files, pruning only old unused images, refusing to save a product with an image pruned
 * meanwhile, and accepting only uploaded photos and bundled illustrations as imageUrl.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { claimProductImage, detectImageType, getProductImage, pruneOrphanProductImages, saveProductImage } from '@/modules/products/images';
import { productInputSchema } from '@/modules/products/types';
import { getProduct, updateProduct } from '@/modules/products/repository';
import { PRODUCT, resetDatabase } from './helpers';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const file = (bytes: Uint8Array, name = 'photo.png', type = 'image/png') => new File([new Uint8Array(bytes)], name, { type });

describe('product images', () => {
  beforeEach(resetDatabase);

  it('detects formats from content, not from name or browser type', () => {
    expect(detectImageType(PNG)).toBe('image/png');
    expect(detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(detectImageType(new TextEncoder().encode('RIFF\x00\x00\x00\x00WEBPVP8 '))).toBe('image/webp');
    expect(detectImageType(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))).toBeNull();
  });

  it('stores an upload, serves it back and links it to a product', async () => {
    const url = await saveProductImage(file(PNG));
    expect(url).toMatch(/^\/api\/product-images\/[0-9a-f-]{36}$/);
    const image = await getProductImage(url.split('/').pop()!);
    expect(image?.contentType).toBe('image/png');
    expect(Buffer.compare(image!.data, PNG)).toBe(0);

    const product = (await getProduct(PRODUCT.roll))!;
    await updateProduct(PRODUCT.roll, { ...product, imageUrl: url });
    expect((await getProduct(PRODUCT.roll))?.imageUrl).toBe(url);
  });

  it('rejects SVG disguised as PNG, empty and oversized files', async () => {
    await expect(saveProductImage(file(new TextEncoder().encode('<svg/>')))).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await expect(saveProductImage(file(new Uint8Array()))).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    const big = new Uint8Array(2 * 1024 * 1024 + 1);
    big.set(PNG);
    await expect(saveProductImage(file(big))).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('prunes only old images that no product uses', async () => {
    const used = await saveProductImage(file(PNG));
    const orphan = await saveProductImage(file(PNG));
    const fresh = await saveProductImage(file(PNG));
    const product = (await getProduct(PRODUCT.roll))!;
    await updateProduct(PRODUCT.roll, { ...product, imageUrl: used });
    await db()`update product_images set created_at = now() - interval '2 days' where id <> ${fresh.split('/').pop()!}`;
    expect(await pruneOrphanProductImages()).toBe(1);
    expect(await getProductImage(used.split('/').pop()!)).not.toBeNull();
    expect(await getProductImage(orphan.split('/').pop()!)).toBeNull();
    expect(await getProductImage(fresh.split('/').pop()!)).not.toBeNull();
  });

  it('refuses saving a product with an image that was pruned meanwhile', async () => {
    await expect(claimProductImage('/api/product-images/00000000-0000-4000-8000-000000000000')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    const url = await saveProductImage(file(PNG));
    await expect(claimProductImage(url)).resolves.toBeUndefined();
    await expect(claimProductImage('/products/rye.svg')).resolves.toBeUndefined();
  });

  it('accepts only uploaded photos and bundled illustrations as imageUrl', async () => {
    const product = (await getProduct(PRODUCT.roll))!;
    const valid = (imageUrl: string) => productInputSchema.safeParse({ ...product, imageUrl }).success;
    expect(valid('')).toBe(true);
    expect(valid('/products/rye.svg')).toBe(true);
    expect(valid('/api/product-images/00000000-0000-4000-8000-000000000000')).toBe(true);
    expect(valid('//evil.example/x.png')).toBe(false);
    expect(valid('https://evil.example/x.png')).toBe(false);
    expect(valid('/api/product-images/------------------------------------')).toBe(false);
    expect(await getProductImage('------------------------------------')).toBeNull();
  });
});
