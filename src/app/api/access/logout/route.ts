/**
 * Route handler for `/api/access/logout`.
 * POST(request) - deletes the demo session cookie and redirects to /access (303).
 */
import { NextResponse, type NextRequest } from 'next/server';
import { DEMO_COOKIE } from '@/modules/access/session';

export async function POST(request: NextRequest) {
  const response = NextResponse.redirect(new URL('/access', request.url), 303);
  response.cookies.delete(DEMO_COOKIE);
  return response;
}
