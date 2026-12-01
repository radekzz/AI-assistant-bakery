-- Creates product_images (JPEG/PNG/WebP, max 2 MB, bytea) with RLS on and no Data API grants.
-- Why Postgres: works locally (the local stack runs without Storage) and on Vercel (no persistent
-- disk); images are small and few.
create table product_images (
  id uuid primary key default gen_random_uuid(),
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  byte_size integer not null check (byte_size between 1 and 2097152),
  data bytea not null,
  created_at timestamptz not null default now()
);

alter table public.product_images enable row level security;
revoke all on public.product_images from anon, authenticated;
