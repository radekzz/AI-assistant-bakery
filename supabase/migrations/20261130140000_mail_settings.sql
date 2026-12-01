-- Creates the singleton mail_settings table (admin-configured outgoing SMTP) with its default row,
-- RLS on and no Data API grants.
-- Notes: the SMTP_URL env variable, if set, takes precedence. The password is stored encrypted with
-- a key derived from APP_SECRET and is never sent to the browser.
create table mail_settings (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default false,
  host text not null default '' check (length(host) <= 255),
  port integer not null default 587 check (port between 1 and 65535),
  secure boolean not null default false,
  username text not null default '' check (length(username) <= 255),
  password_encrypted text,
  from_address text not null default '' check (length(from_address) <= 320),
  updated_at timestamptz not null default now()
);
insert into mail_settings (id) values (1);

alter table public.mail_settings enable row level security;
revoke all on public.mail_settings from anon, authenticated;
