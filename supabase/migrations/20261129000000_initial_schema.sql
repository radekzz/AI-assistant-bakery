-- BakePlan initial schema: bakery_settings (singleton), products, reservations + reservation_items,
-- production_plans + production_plan_items, voice_providers, voice_settings (singleton),
-- voice_sessions, outbox_events + processed_events (transactional outbox, consumer dedupe),
-- rate_limits (fixed windows, works across serverless instances), is_admin() and RLS.
--
-- Access model:
--   * The Next.js server talks to Postgres directly (DATABASE_URL) and is the only component that
--     reads or writes business data.
--   * The Supabase Data API roles (anon, authenticated) get no table grants (RLS on, all revoked),
--     so the demo password cannot be bypassed by calling Supabase directly.
--   * Authenticated admins (app_metadata.role = 'admin') may only SELECT reservations and
--     production_plans, which drive Realtime refresh signals (added to supabase_realtime if present).
--
-- Notes:
--   * opening_hours: ISO weekday "1" (Mon) .. "7" (Sun) -> {"open","close"} "HH:MM", or null when closed.
--   * Cutoff: reservations for pickup day D close at (D - cutoff_days_before) + cutoff_time in bakery time.
--   * price_minor / *_price_minor / total_minor are CZK minor units (haléře); voice money is integer
--     micro-USD (1 USD = 1 000 000).
--   * reservations store only the SHA-256 of the customer access token, never the token.
--   * reservation_items snapshot product name and price so later product changes do not alter them.
--   * production_plans.version increments per recalculation; its row lock serializes recalculations
--     of one day. closed_at is set once the cutoff passed and the final calculation ran.
--   * production_plan_items: calculated_buffer is from product config, applied_buffer after capacity;
--     manual_adjustment is the owner's correction kept separate so recalculation never overwrites it.
--   * voice_sessions: reserved_micros is held while active (0 once settled), accrued_micros is the
--     server-measured cost used to stop turns over the reservation, cost_micros NULL = not settled
--     (never 0 just because usage is unknown), usage_source says how it was derived, NULL usage
--     counters mean "not available" (not zero), turn_locked_until is a short lease allowing one paid
--     turn per call at a time, client_key is a hash of the demo session cookie for per-visitor limits.
--   * estimated_max_call_micros is a conservative per-call estimate reserved before a call starts.

create extension if not exists pgcrypto;

create table bakery_settings (
  id smallint primary key default 1 check (id = 1),
  name text not null check (length(name) between 1 and 120),
  opening_hours jsonb not null,
  closed_dates date[] not null default '{}',
  cutoff_days_before smallint not null default 0 check (cutoff_days_before between 0 and 7),
  cutoff_time time not null default '00:00',
  pickup_slot_minutes smallint not null default 30 check (pickup_slot_minutes in (10, 15, 20, 30, 60)),
  max_days_ahead smallint not null default 14 check (max_days_ahead between 1 and 60),
  updated_at timestamptz not null default now()
);

create table products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  description text not null default '' check (length(description) <= 500),
  price_minor integer not null check (price_minor between 0 and 10000000),
  image_url text check (image_url is null or length(image_url) <= 500),
  ingredients text not null default '' check (length(ingredients) <= 1000),
  allergens text[] not null default '{}',
  is_active boolean not null default true,
  archived_at timestamptz,
  daily_capacity integer not null check (daily_capacity between 1 and 100000),
  buffer_type text not null check (buffer_type in ('fixed', 'percentage')),
  buffer_value integer not null check (buffer_value >= 0),
  buffer_minimum integer not null default 0 check (buffer_minimum >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_percentage_range check (buffer_type <> 'percentage' or buffer_value <= 500),
  constraint products_name_unique unique (name)
);

create table reservations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  access_token_hash text not null unique,
  source text not null check (source in ('online', 'voice', 'manual')),
  status text not null default 'confirmed' check (status in ('confirmed', 'cancelled', 'collected', 'no_show')),
  pickup_date date not null,
  pickup_time time not null,
  customer_name text not null check (length(customer_name) between 1 and 80),
  customer_phone text not null check (customer_phone ~ '^\+[0-9]{9,15}$'),
  total_minor integer not null check (total_minor >= 0),
  idempotency_key text not null unique check (length(idempotency_key) between 8 and 200),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  cancelled_at timestamptz,
  collected_at timestamptz
);

create index reservations_pickup_date_status_idx on reservations (pickup_date, status);
create index reservations_created_at_idx on reservations (created_at desc);

create table reservation_items (
  reservation_id uuid not null references reservations (id) on delete cascade,
  product_id uuid not null references products (id) on delete restrict,
  product_name text not null,
  unit_price_minor integer not null check (unit_price_minor >= 0),
  quantity integer not null check (quantity between 1 and 1000),
  primary key (reservation_id, product_id)
);

create index reservation_items_product_idx on reservation_items (product_id);

create table production_plans (
  plan_date date primary key,
  version bigint not null default 0,
  recalculated_at timestamptz,
  closed_at timestamptz
);

create table production_plan_items (
  plan_date date not null references production_plans (plan_date) on delete cascade,
  product_id uuid not null references products (id) on delete restrict,
  reserved_quantity integer not null check (reserved_quantity >= 0),
  calculated_buffer integer not null check (calculated_buffer >= 0),
  applied_buffer integer not null check (applied_buffer >= 0),
  capacity integer not null check (capacity > 0),
  auto_quantity integer not null check (auto_quantity >= 0),
  manual_adjustment integer not null default 0 check (manual_adjustment between -100000 and 100000),
  final_quantity integer generated always as (greatest(reserved_quantity, auto_quantity + manual_adjustment)) stored,
  capacity_limited boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (plan_date, product_id)
);

create table voice_providers (
  id text primary key check (id in ('browser-gemini', 'openai-pipeline', 'openai-realtime')),
  enabled boolean not null default true,
  priority smallint not null,
  daily_budget_micros bigint not null check (daily_budget_micros >= 0),
  monthly_budget_micros bigint not null check (monthly_budget_micros >= 0),
  estimated_max_call_micros bigint not null check (estimated_max_call_micros >= 0),
  unavailable_until timestamptz,
  unavailable_reason text check (length(unavailable_reason) <= 200),
  updated_at timestamptz not null default now(),
  constraint voice_providers_priority_unique unique (priority) deferrable initially deferred
);

create table voice_settings (
  id smallint primary key default 1 check (id = 1),
  receptionist_enabled boolean not null default true,
  preferred_provider text not null references voice_providers (id),
  auto_fallback boolean not null default true,
  greeting text not null check (length(greeting) between 1 and 300),
  max_call_seconds integer not null default 180 check (max_call_seconds between 30 and 900),
  inactivity_seconds integer not null default 30 check (inactivity_seconds between 10 and 300),
  global_daily_budget_micros bigint not null check (global_daily_budget_micros >= 0),
  global_monthly_budget_micros bigint not null check (global_monthly_budget_micros >= 0),
  fallback_threshold_percent smallint not null default 80 check (fallback_threshold_percent between 1 and 100),
  max_concurrent_calls smallint not null default 2 check (max_concurrent_calls between 1 and 50),
  max_daily_paid_calls integer not null default 20 check (max_daily_paid_calls between 0 and 10000),
  updated_at timestamptz not null default now()
);

create table voice_sessions (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null references voice_providers (id),
  model text not null,
  status text not null default 'active' check (status in ('active', 'completed', 'failed', 'expired')),
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_activity_at timestamptz not null default now(),
  ended_at timestamptz,
  is_paid boolean not null,
  reserved_micros bigint not null default 0 check (reserved_micros >= 0),
  accrued_micros bigint not null default 0 check (accrued_micros >= 0),
  cost_micros bigint check (cost_micros >= 0),
  currency text not null default 'USD' check (currency = 'USD'),
  usage_source text check (usage_source in ('server', 'client_reported', 'estimated')),
  input_text_tokens integer,
  output_text_tokens integer,
  input_audio_tokens integer,
  output_audio_tokens integer,
  cached_tokens integer,
  transcription_seconds integer,
  speech_characters integer,
  turns integer not null default 0,
  turn_locked_until timestamptz,
  client_key text not null,
  external_call_id text,
  outcome text check (outcome in ('reservation_created', 'reservation_changed', 'no_reservation', 'failed')),
  reservation_id uuid references reservations (id) on delete set null,
  failure_reason text check (length(failure_reason) <= 300)
);

create index voice_sessions_active_idx on voice_sessions (expires_at) where status = 'active';
create index voice_sessions_started_idx on voice_sessions (started_at);

create table outbox_events (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  version smallint not null default 1,
  payload jsonb not null,
  correlation_id uuid not null,
  occurred_at timestamptz not null default now(),
  published_at timestamptz,
  attempts integer not null default 0,
  last_error text
);

create index outbox_events_unpublished_idx on outbox_events (occurred_at) where published_at is null;

create table processed_events (
  event_id uuid not null,
  consumer text not null,
  processed_at timestamptz not null default now(),
  primary key (event_id, consumer)
);

create table rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (key, window_start)
);

create index rate_limits_window_idx on rate_limits (window_start);

create or replace function public.is_admin() returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'bakery_settings', 'products', 'reservations', 'reservation_items',
    'production_plans', 'production_plan_items', 'voice_settings', 'voice_providers',
    'voice_sessions', 'outbox_events', 'processed_events', 'rate_limits'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

grant select on public.reservations, public.production_plans to authenticated;

create policy reservations_admin_select on public.reservations
  for select to authenticated using (public.is_admin());

create policy production_plans_admin_select on public.production_plans
  for select to authenticated using (public.is_admin());

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.reservations, public.production_plans;
  end if;
end $$;
