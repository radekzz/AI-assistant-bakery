-- Demo data for "Pekárna U Kvásku" (fictional bakery, no real personal data): bakery_settings,
-- products, voice_providers and voice_settings.
-- Notes: the admin user is NOT created here (no credentials in SQL); see `npm run setup:admin`.
-- Economy (browser-gemini) is the preferred voice provider (near-zero cost within free quotas).
-- Provider estimates are conservative upper bounds per minute of call; a call reserves
-- estimate x max call minutes (see src/voice/pricing.ts). Prices are in minor units, budgets in micro-USD.

insert into bakery_settings (id, name, opening_hours, closed_dates, cutoff_mode, cutoff_days_before, cutoff_time, pickup_slot_minutes, max_days_ahead)
values (
  1,
  'Pekárna U Kvásku',
  '{
    "1": {"open": "06:30", "close": "18:00"},
    "2": {"open": "06:30", "close": "18:00"},
    "3": {"open": "06:30", "close": "18:00"},
    "4": {"open": "06:30", "close": "18:00"},
    "5": {"open": "06:30", "close": "18:00"},
    "6": {"open": "07:00", "close": "12:00"},
    "7": null
  }'::jsonb,
  array['2026-12-24', '2026-12-25', '2026-12-26', '2027-01-01']::date[],
  'previous_closing',
  0,
  '00:00',
  30,
  14
);

insert into products (id, name, description, price_minor, image_url, ingredients, allergens, daily_capacity, buffer_type, buffer_value, buffer_minimum, sort_order) values
  ('00000000-0000-4000-8000-000000000001', 'Kváskový chléb', 'Pšenično-žitný chléb na vlastním kvásku, pečený na kameni. 1 kg.', 8900, '/products/sourdough.svg',
   'pšeničná mouka, žitná mouka, voda, žitný kvásek, sůl', array['gluten'], 80, 'fixed', 15, 0, 10),
  ('00000000-0000-4000-8000-000000000002', 'Žitný chléb', 'Tmavý žitný chléb s kmínem. 800 g.', 7900, '/products/rye.svg',
   'žitná mouka, pšeničná mouka, voda, žitný kvásek, sůl, kmín', array['gluten'], 60, 'fixed', 10, 0, 20),
  ('00000000-0000-4000-8000-000000000003', 'Rohlík', 'Klasický tukový rohlík. 43 g.', 400, '/products/roll.svg',
   'pšeničná mouka, voda, řepkový olej, droždí, sůl, cukr', array['gluten'], 600, 'percentage', 40, 50, 30),
  ('00000000-0000-4000-8000-000000000004', 'Houska', 'Pletená houska sypaná mákem. 60 g.', 600, '/products/bun.svg',
   'pšeničná mouka, voda, droždí, řepkový olej, sůl, mák', array['gluten'], 300, 'percentage', 30, 30, 40),
  ('00000000-0000-4000-8000-000000000005', 'Máslový croissant', 'Croissant z laminovaného těsta s máslem. 70 g.', 3900, '/products/croissant.svg',
   'pšeničná mouka, máslo, mléko, cukr, vejce, droždí, sůl', array['gluten', 'milk', 'eggs'], 120, 'percentage', 25, 10, 50),
  ('00000000-0000-4000-8000-000000000006', 'Bageta', 'Francouzská bageta s křupavou kůrkou. 250 g.', 3500, '/products/baguette.svg',
   'pšeničná mouka, voda, kvásek, droždí, sůl', array['gluten'], 60, 'percentage', 30, 5, 60),
  ('00000000-0000-4000-8000-000000000007', 'Makový koláč', 'Kynutý koláč s makovou náplní. 90 g.', 2900, '/products/poppy-cake.svg',
   'pšeničná mouka, mák, mléko, cukr, máslo, vejce, droždí', array['gluten', 'milk', 'eggs'], 80, 'fixed', 10, 0, 70),
  ('00000000-0000-4000-8000-000000000008', 'Tvarohový koláč', 'Kynutý koláč s tvarohem a rozinkami. 90 g.', 3200, '/products/curd-cake.svg',
   'pšeničná mouka, tvaroh, mléko, cukr, máslo, vejce, rozinky, droždí', array['gluten', 'milk', 'eggs', 'sulphites'], 80, 'fixed', 10, 0, 80);

update products set translations = '{"en": {"name": "Sourdough bread", "description": "Wheat and rye bread on our own sourdough, baked on stone. 1 kg.", "ingredients": "wheat flour, rye flour, water, rye sourdough, salt"}}'::jsonb where id = '00000000-0000-4000-8000-000000000001';
update products set translations = '{"en": {"name": "Rye bread", "description": "Dark rye bread with caraway. 800 g.", "ingredients": "rye flour, wheat flour, water, rye sourdough, salt, caraway"}}'::jsonb where id = '00000000-0000-4000-8000-000000000002';
update products set translations = '{"en": {"name": "Bread roll", "description": "Classic Czech soft roll (rohlík). 43 g.", "ingredients": "wheat flour, water, rapeseed oil, yeast, salt, sugar"}}'::jsonb where id = '00000000-0000-4000-8000-000000000003';
update products set translations = '{"en": {"name": "Braided bun", "description": "Braided bun topped with poppy seeds (houska). 60 g.", "ingredients": "wheat flour, water, yeast, rapeseed oil, salt, poppy seeds"}}'::jsonb where id = '00000000-0000-4000-8000-000000000004';
update products set translations = '{"en": {"name": "Butter croissant", "description": "Croissant made of laminated butter dough. 70 g.", "ingredients": "wheat flour, butter, milk, sugar, eggs, yeast, salt"}}'::jsonb where id = '00000000-0000-4000-8000-000000000005';
update products set translations = '{"en": {"name": "Baguette", "description": "French baguette with a crispy crust. 250 g.", "ingredients": "wheat flour, water, sourdough, yeast, salt"}}'::jsonb where id = '00000000-0000-4000-8000-000000000006';
update products set translations = '{"en": {"name": "Poppy seed pastry", "description": "Yeast pastry with poppy seed filling. 90 g.", "ingredients": "wheat flour, poppy seeds, milk, sugar, butter, eggs, yeast"}}'::jsonb where id = '00000000-0000-4000-8000-000000000007';
update products set translations = '{"en": {"name": "Curd cheese pastry", "description": "Yeast pastry with curd cheese and raisins. 90 g.", "ingredients": "wheat flour, curd cheese, milk, sugar, butter, eggs, raisins, yeast"}}'::jsonb where id = '00000000-0000-4000-8000-000000000008';

insert into voice_providers (id, enabled, priority, daily_budget_micros, monthly_budget_micros, estimated_per_minute_micros) values
  ('browser-gemini', true, 1, 500000, 2000000, 17000),
  ('openai-pipeline', true, 2, 500000, 2000000, 27000),
  ('openai-realtime', true, 3, 750000, 3000000, 84000);

insert into voice_settings (
  id, receptionist_enabled, preferred_provider, auto_fallback, greeting, max_call_seconds, inactivity_seconds,
  global_daily_budget_micros, global_monthly_budget_micros, fallback_threshold_percent, max_concurrent_calls, max_daily_paid_calls
) values (
  1, true, 'browser-gemini', true,
  'Dobrý den, tady Pekárna U Kvásku. Jsem AI asistentka a ráda vám pomůžu s rezervací pečiva. Co si přejete?',
  300, 30, 1000000, 5000000, 80, 2, 20
);
