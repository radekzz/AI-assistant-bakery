/**
 * Next.js proxy: global demo protection. Every page and API requires a valid signed demo cookie, except PUBLIC_PATHS:
 * /access, /api/access (the password gate itself, rate limited), /api/inngest (verified by the Inngest signing key instead),
 * /api/product-images (public product photos, read-only, CDN-cacheable) and /robots.txt.
 * - proxy(request): redirects to /access (or returns 401 JSON for /api/*) without a valid demo cookie; for /admin refreshes the
 *   Supabase auth session and redirects non-admins to /admin/login. This is an optimistic check only; real admin
 *   authorization happens server-side in each admin page, action and route.
 * - config.matcher: paths the proxy runs on. All responses get an X-Robots-Tag noindex header.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { DEMO_COOKIE, demoAccessEnabled, verifyDemoSessionValue } from '@/modules/access/session';

const PUBLIC_PATHS = ['/access', '/api/access', '/api/inngest', '/api/product-images', '/robots.txt'];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (!isPublic && demoAccessEnabled()) {
    const visitor = await verifyDemoSessionValue(request.cookies.get(DEMO_COOKIE)?.value);
    if (!visitor) {
      if (pathname.startsWith('/api/')) {
        return withHeaders(NextResponse.json({ ok: false, error: { code: 'UNAUTHORIZED', message: 'Demo access required' } }, { status: 401 }));
      }
      const url = request.nextUrl.clone();
      url.pathname = '/access';
      url.search = pathname === '/' ? '' : `?next=${encodeURIComponent(pathname + request.nextUrl.search)}`;
      return withHeaders(NextResponse.redirect(url));
    }
  }

  if (pathname.startsWith('/admin')) return withHeaders(await refreshAdminSession(request));
  return withHeaders(NextResponse.next());
}

async function refreshAdminSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });
  const { data } = await supabase.auth.getUser();
  if ((!data.user || data.user.app_metadata?.role !== 'admin') && request.nextUrl.pathname !== '/admin/login') {
    const url = request.nextUrl.clone();
    url.pathname = '/admin/login';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return response;
}

function withHeaders(response: NextResponse): NextResponse {
  response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|products/|sounds/).*)'],
};
