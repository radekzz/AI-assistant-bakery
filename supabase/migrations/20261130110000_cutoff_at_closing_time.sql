-- Adds bakery_settings.cutoff_mode and switches the existing bakery to 'previous_closing':
--   previous_closing: reservations for pickup day D close at the closing time of the last open day
--                     before D (the overnight bake starts after closing).
--   fixed:            (D - cutoff_days_before) at cutoff_time, as before.
alter table bakery_settings
  add column cutoff_mode text not null default 'fixed' check (cutoff_mode in ('previous_closing', 'fixed'));

update bakery_settings set cutoff_mode = 'previous_closing';
