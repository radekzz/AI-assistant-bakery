/**
 * Next.js configuration: security headers on every route (noindex, no framing, nosniff,
 * same-origin referrer, microphone allowed only for our own origin for the voice receptionist),
 * Tailwind via Turbopack, and a 3 MB server action body limit.
 * Notes: Cache Components stay off because nearly every page shows live operational data.
 * The body limit exists for product photo uploads (<= 2 MB, validated in the action).
 * `agentRules: false` stops `next dev` from injecting its rules block into agents.md.
 * NEXT_DIST_DIR lets the E2E suite build into its own folder (.next-e2e): a `next build` into the shared .next
 * while `next dev` runs made the dev server reload the page in an endless loop (2026-12-01).
 */
import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'same-origin' },
  { key: 'Permissions-Policy', value: 'microphone=(self), camera=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: '3mb' } },
  agentRules: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
