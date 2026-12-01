/**
 * Route handler for `/api/product-images/[id]`.
 * GET(_request, ctx) - returns the stored product photo for `ctx.params.id`, or 404.
 * Notes: public like the static /products/*.svg files, product photos are not sensitive. An id never changes its content (a new upload gets a new id), so the response is immutable; s-maxage lets Vercel's CDN cache it, so repeated views do not read the bytes from Postgres.
 */
import { getProductImage } from '@/modules/products/images';

export async function GET(_request: Request, ctx: RouteContext<'/api/product-images/[id]'>) {
  const { id } = await ctx.params;
  const image = await getProductImage(id);
  if (!image) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(image.data), {
    headers: {
      'Content-Type': image.contentType,
      'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}
